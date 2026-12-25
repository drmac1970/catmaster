#!/usr/bin/env python3
# CatMaster CR-0038 (v1.15.0): persistent warm BlueMagpie-TTS worker (OpenFormosa, Apache-2.0)
# 台灣口音、中英夾雜的開源語音合成；接受「語者向量 (.pt)」指定女聲／男聲或使用者自訂聲線。
# Protocol: JSON-lines over stdin -> stdout
#   request : {"id": 1, "text": "...", "voice": "/abs/path/xiaobei.pt", "speed": 1.0, "cfg": 2.0}
#   response: {"id": 1, "ok": true, "ms": 2300, "dur": 4.1, "sr": 48000}
#             {"id": 1, "ok": false, "error": "..."}
# 注意：本 worker 只載入 BlueMagpie 模型；語者向量由離線工具（tools/bluemagpie_add_voice.py，
# 另開程序）以 speechbrain ECAPA 抽取，不在此程序內執行，避免兩個框架在同程序互相干擾。
import json, os, sys, time, traceback

def _out(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()

def _pick_device():
    want = (os.environ.get("CATMASTER_BM_DEVICE") or "auto").strip().lower()
    if want in ("cpu", "mps", "cuda"):
        return want
    try:
        import torch
        if torch.backends.mps.is_available():
            return "mps"
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"

def _patch_snake_for_mps(device):
    # PyTorch 2.15 + MPS 的 TorchScript 圖融合器有時會把 ScriptFunction(snake) 丟給 CPU fuser，
    # 隨機出現 NotImplementedError: Unknown device for graph fuser（同一句有時成功有時失敗）。
    # snake 只是 reshape/reciprocal/sin/pow 的逐元素運算，換成等價 Python 版對 RTF 幾乎沒影響，
    # 並徹底避開此 bug；僅 MPS 需要，CPU 保留原本 scripted 版。
    if device != "mps":
        return False
    try:
        import torch
        import bluemagpie._vendor.voxcpm.modules.audiovae.audio_vae_v2 as av2

        def _snake_py(x, alpha):
            shape = x.shape
            x = x.reshape(shape[0], shape[1], -1)
            x = x + (alpha + 1e-9).reciprocal() * torch.sin(alpha * x).pow(2)
            return x.reshape(shape)

        av2.snake = _snake_py
        return True
    except Exception:
        return False

def main():
    model_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/CatMaster-3d/tts-models/BlueMagpie-TTS")
    t0 = time.perf_counter()
    try:
        os.environ.setdefault("TQDM_DISABLE", "1")
        import numpy as np
        import torch
        import soundfile as sf
        from transformers import PreTrainedTokenizerFast
        from bluemagpie import BlueMagpieModel

        device = _pick_device()
        try:
            from transformers.utils import logging as hf_logging
            hf_logging.set_verbosity_error()
        except Exception:
            pass
        tok = PreTrainedTokenizerFast(tokenizer_file=os.path.join(model_dir, "tokenizer.json"))

        def _build(dev):
            return BlueMagpieModel.from_local(model_dir, tokenizer=tok, training=False, device=dev)

        patched = _patch_snake_for_mps(device)
        model = _build(device)
        sr = int(model.sample_rate)
        centroids = {}
        load_ms = round((time.perf_counter() - t0) * 1000, 1)
        _out({"ready": True, "loadMs": load_ms, "sampleRate": sr, "device": device, "snakePatched": patched})
    except Exception as e:
        _out({"ready": False, "error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-600:]})
        return

    def centroid_for(path):
        if path not in centroids:
            c = torch.load(path, map_location="cpu", weights_only=True)
            centroids[path] = c.to(dtype=torch.float32).reshape(-1)
        return centroids[path]

    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            if req.get("cmd") == "ping":
                _out({"id": req_id, "ok": True, "pong": True})
                continue
            text = str(req.get("text") or "").replace("\r", " ").replace("\n", " ").strip()
            if not text:
                raise ValueError("missing text")
            out_path = str(req.get("out") or "")
            if not out_path:
                raise ValueError("missing out path")
            voice = str(req.get("voice") or "")
            if not voice or not os.path.exists(voice):
                raise FileNotFoundError(f"voice centroid not found: {voice}")
            speed = float(req.get("speed", 1.0) or 1.0)
            speed = max(0.6, min(1.6, speed))
            cfg = float(req.get("cfg", 2.0) or 2.0)
            centroid = centroid_for(voice)

            def _gen():
                return model.generate(
                    target_text=text,
                    speaker_centroid=centroid,
                    cfg_value=cfg,
                    speed=speed,
                    stop_threshold=0.65,
                    stop_consecutive=2,
                    # README：離線合成建議開啟異常輸出重試（重複／超長雜訊）；搭配下方低音量重抽
                    retry_badcase=True,
                    retry_badcase_max_times=2,
                    retry_badcase_ratio_threshold=6.0,
                )

            def _gen_safe():
                nonlocal model, device
                try:
                    return _gen()
                except NotImplementedError as e:
                    # MPS 的 TorchScript 圖融合器殘留問題：清快取重試一次，再不行整顆模型改用 CPU（約 15 秒重建）
                    if "fuser" not in str(e):
                        raise
                    try:
                        torch.mps.empty_cache()
                    except Exception:
                        pass
                    try:
                        return _gen()
                    except NotImplementedError:
                        try:
                            torch.mps.empty_cache()
                        except Exception:
                            pass
                        model = None
                        device = "cpu"
                        model = _build("cpu")
                        return _gen()

            # 離線合成偶有低音量退化（實測 rms≈0.026 的含糊音，同句種子不同就正常）；音量過低時換隨機種子重抽，
            # 最多 3 次、取 rms 最大者（正常輸出 rms 約 0.05–0.25，門檻 0.035 幾乎不會誤觸）。
            ts = time.perf_counter()
            best = None
            tries = 0
            for _attempt in range(3):
                tries += 1
                audio = _gen_safe()
                wav = audio.detach().cpu().to(torch.float32).reshape(-1).numpy()
                if not np.all(np.isfinite(wav)):
                    raise ValueError("non-finite samples")
                rms = float(np.sqrt(np.mean(np.square(wav)))) if wav.size else 0.0
                if best is None or rms > best[1]:
                    best = (wav, rms)
                if rms >= 0.035:
                    break
            wav, rms = best
            gen_ms = round((time.perf_counter() - ts) * 1000, 1)
            peak = float(np.abs(wav).max()) if wav.size else 0.0
            if peak > 0.999:
                wav = wav * (0.999 / peak)
            sf.write(out_path, wav, sr, subtype="PCM_16")
            _out({"id": req_id, "ok": True, "ms": gen_ms, "dur": round(len(wav) / max(1, sr), 2), "sr": sr, "peak": round(peak, 3), "rms": round(rms, 4), "tries": tries})
        except Exception as e:
            _out({"id": req_id, "ok": False, "error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-400:]})

if __name__ == "__main__":
    main()
