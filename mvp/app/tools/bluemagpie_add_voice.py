#!/usr/bin/env python3
# CatMaster CR-0038（v1.15.0）：把一段「你有權使用的聲音」做成 BlueMagpie-TTS 自訂聲線
# 用法（用 BlueMagpie 的虛擬環境 Python 執行；抽取與合成分開程序，避免兩個框架互相干擾）：
#   ~/CatMaster-3d/bluemagpie-venv/bin/python tools/bluemagpie_add_voice.py \
#       --audio my_voice.wav [--audio part2.wav ...] --id myvoice --name "我的聲音" --gender female
# 產出：~/CatMaster-3d/tts-voices/<id>.pt（語者向量）與 <id>.json（顯示名稱、性別）→ 重開 CatMaster 後
# 「進階設定 → AI 對話與語音 → 語音聲音」會多出「🎤 自訂：<名稱>」可選；性別填 female／male 時也會列入「自動」候選（不覆蓋預設）。
# 提醒：只使用你自己或已取得本人同意的聲音；未經同意複製他人聲音可能違法。
import argparse, json, os, re, sys

def main():
    ap = argparse.ArgumentParser(description="BlueMagpie-TTS 自訂聲線（語者向量）抽取工具")
    ap.add_argument("--audio", action="append", required=True, help="參考錄音 wav/flac（同一人、乾淨、至少 3 秒；可重複指定多段更穩）")
    ap.add_argument("--id", required=True, help="聲線代號（英數與 _ -，最長 24 字）")
    ap.add_argument("--name", default="", help="顯示名稱（預設同代號）")
    ap.add_argument("--gender", choices=["female", "male", "any"], default="any")
    ap.add_argument("--out-dir", default=os.environ.get("CATMASTER_BM_VOICES") or os.path.expanduser("~/CatMaster-3d/tts-voices"))
    a = ap.parse_args()
    vid = a.id.strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,24}", vid):
        sys.exit("✖ --id 只能用英文字母、數字、_、-（1–24 字）")
    for p in a.audio:
        if not os.path.exists(p):
            sys.exit("✖ 找不到參考錄音：" + p)
    import torch
    from bluemagpie import extract_speaker_centroid
    try:
        c = extract_speaker_centroid(a.audio if len(a.audio) > 1 else a.audio[0], device="cpu")
    except Exception as e:
        sys.exit("✖ 抽取聲線失敗：" + str(e) + "（需要 3 秒以上乾淨單人語音；仍在網路環境下首次會下載 speechbrain ECAPA 模型）")
    os.makedirs(a.out_dir, exist_ok=True)
    pt = os.path.join(a.out_dir, vid + ".pt")
    torch.save(c.detach().cpu().to(torch.float32).reshape(-1), pt)
    with open(os.path.join(a.out_dir, vid + ".json"), "w", encoding="utf-8") as f:
        json.dump({"name": (a.name or vid)[:24], "gender": a.gender}, f, ensure_ascii=False)
    print("✔ 已建立自訂聲線：", (a.name or vid), "→", pt)
    print("  重開 CatMaster 後在「進階設定 → AI 對話與語音 → 語音聲音」選擇「🎤 自訂：" + (a.name or vid) + "」。")
    print("  要移除：刪掉", pt, "與同名 .json 即可。")

if __name__ == "__main__":
    main()
