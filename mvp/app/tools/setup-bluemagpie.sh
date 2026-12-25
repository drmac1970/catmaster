#!/usr/bin/env bash
# CatMaster CR-0038（v1.15.0）：安裝預設語音引擎 BlueMagpie-TTS（OpenFormosa，Apache-2.0；台灣口音、中英夾雜）
# 做四件事（全部裝在使用者家目錄，不進版控）：
#   1. git clone OpenFormosa/BlueMagpie-TTS → ~/CatMaster-3d/BlueMagpie-TTS
#   2. 建 Python 3.10–3.12 虛擬環境 ~/CatMaster-3d/bluemagpie-venv（PyTorch 2.15 + speechbrain；2.16 起移除 torch.jit.script，BlueMagpie 會載入失敗）
#   3. 從 Hugging Face 下載模型權重約 8.2 GB → ~/CatMaster-3d/tts-models/BlueMagpie-TTS（不抓 checkpoints/ 內的研究限定語者向量）
#   4. 最終檢查；完成後重開 CatMaster 即預設使用 BlueMagpie-TTS
# 需求：macOS（Apple Silicon 建議，MPS 加速）或 Linux、Python 3.10–3.12、約 12 GB 可用磁碟、網路（僅安裝時）。
# 用法： bash tools/setup-bluemagpie.sh
set -euo pipefail

ROOT="${CATMASTER_BM_ROOT:-$HOME/CatMaster-3d}"
REPO="$ROOT/BlueMagpie-TTS"
VENV="$ROOT/bluemagpie-venv"
MODEL="$ROOT/tts-models/BlueMagpie-TTS"
HF_MODEL="OpenFormosa/BlueMagpie-TTS"
export PIP_USER=0 PIP_DISABLE_PIP_VERSION_CHECK=1

say() { printf '\n\033[1;36m[BlueMagpie-TTS]\033[0m %s\n' "$*"; }

# 0) Python 3.10–3.12
PY="${CATMASTER_BM_PYTHON:-}"
if [ -z "$PY" ]; then
  for c in python3.12 python3.11 python3.10; do
    if command -v "$c" >/dev/null 2>&1; then PY="$(command -v "$c")"; break; fi
  done
fi
if [ -z "$PY" ]; then
  echo "✖ 找不到 Python 3.10–3.12。BlueMagpie-TTS 目前不支援 3.13 以上；請先安裝（例如 brew install python@3.12）再重跑。"; exit 1
fi
PYV="$("$PY" -c 'import sys;print("%d.%d"%sys.version_info[:2])')"
case "$PYV" in 3.10|3.11|3.12) ;; *) echo "✖ $PY 是 Python $PYV；需要 3.10–3.12。可用 CATMASTER_BM_PYTHON=/path/to/python3.12 指定。"; exit 1;; esac
say "使用 Python $PYV（$PY）"

# 1) 原始碼
if [ ! -d "$REPO/.git" ]; then
  say "下載 BlueMagpie-TTS 原始碼 → $REPO"
  git clone --depth 1 https://github.com/OpenFormosa/BlueMagpie-TTS.git "$REPO"
else
  say "已有原始碼 $REPO（更新中…）"
  git -C "$REPO" pull --ff-only || echo "（更新失敗，沿用現有版本）"
fi

# 2) 虛擬環境
if [ ! -x "$VENV/bin/python" ]; then
  say "建立虛擬環境 → $VENV"
  "$PY" -m venv "$VENV"
fi
VPY="$VENV/bin/python"
"$VPY" -m pip install -U pip wheel setuptools >/dev/null
say "安裝 PyTorch 2.15（BlueMagpie-TTS 需要 torch.jit.script；2.16 已移除）"
"$VPY" -m pip install "torch==2.15.0"
say "安裝 BlueMagpie-TTS 與聲音複製工具（soundfile、speechbrain）"
"$VPY" -m pip install -e "$REPO[speaker]"

# 保險：若相依套件把 torch 拉成 2.16+，退回 2.15（torchaudio 版本不合時 BlueMagpie 會自動改用 scipy 重取樣）
if ! "$VPY" - <<'PY'
import sys, torch
sys.exit(0 if hasattr(torch.jit, "script") else 1)
PY
then
  say "修正 PyTorch 版本 → 2.15.0"
  "$VPY" -m pip install --force-reinstall --no-deps "torch==2.15.0"
fi

# 3) 模型權重（排除 checkpoints/：內附語者向量僅限研究用途，CatMaster 不用）
mkdir -p "$MODEL"
if [ ! -f "$MODEL/pytorch_model.bin" ] || [ ! -f "$MODEL/audiovae.pth" ]; then
  FREE_GB="$(df -Pk "$ROOT" | awk 'NR==2{printf "%.0f", $4/1048576}')"
  if [ "${FREE_GB:-99}" -lt 12 ]; then echo "✖ 磁碟空間只剩 ${FREE_GB} GB，BlueMagpie-TTS 需要約 12 GB 可用空間。"; exit 1; fi
  say "下載模型權重（約 8.2 GB，依網路約 2–10 分鐘）→ $MODEL"
  "$VPY" - "$MODEL" "$HF_MODEL" <<'PY'
import sys
from huggingface_hub import snapshot_download
d = snapshot_download(sys.argv[2], local_dir=sys.argv[1], ignore_patterns=["checkpoints/*"], allow_patterns=["*.json", "*.bin", "*.pth", "*.md", "assets/*"])
print("下載完成：", d)
PY
else
  say "模型權重已存在：$MODEL"
fi

# 4) 最終檢查
say "檢查安裝"
"$VPY" - "$MODEL" <<'PY'
import os, sys, torch
from transformers import PreTrainedTokenizerFast
m = sys.argv[1]
for f in ("pytorch_model.bin", "audiovae.pth", "config.json", "tokenizer.json"):
    assert os.path.getsize(os.path.join(m, f)) > 0, "缺少 " + f
import bluemagpie, soundfile, speechbrain  # noqa: F401
from speechbrain.inference.speaker import EncoderClassifier  # noqa: F401
print("torch", torch.__version__, "| torch.jit.script", hasattr(torch.jit, "script"), "| MPS", bool(getattr(torch.backends, "mps", None) and torch.backends.mps.is_available()))
print("模型檔案 OK：", ", ".join(sorted(os.listdir(m))))
PY

# 5) 預設聲線向量（隨 App 附在 electron/voices/bluemagpie/，由 Apache-2.0 的 Kokoro 合成語音抽出，可商用）
APP_VOICES="$(cd "$(dirname "$0")/.." && pwd)/electron/voices/bluemagpie"
if [ -d "$APP_VOICES" ]; then say "預設聲線向量已內建：$(ls "$APP_VOICES"/*.pt 2>/dev/null | wc -l | tr -d ' ') 組（$APP_VOICES）"; fi

say "完成！請重開 CatMaster（~/Desktop/Projects/CatMaster/mvp/start-catmaster.command）。"
say "自訂聲線：$VPY $(cd "$(dirname "$0")" && pwd)/bluemagpie_add_voice.py --audio 參考錄音.wav --id myvoice --name 我的聲音 --gender female"
