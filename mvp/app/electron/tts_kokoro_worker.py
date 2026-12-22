#!/usr/bin/env python3
# CatMaster CR-0024: Persistent warm Sherpa-ONNX Kokoro-82M (Apache-2.0) Neural TTS worker
# Protocol: JSON-lines over stdin -> stdout
import json, os, sys, time, traceback

def main():
    model_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/CatMaster-3d/tts-models/kokoro-multi-lang-v1_0")
    t0 = time.perf_counter()
    import sherpa_onnx
    import soundfile as sf
    try:
        from opencc import OpenCC
        cc = OpenCC("t2s")
    except Exception:
        cc = None

    cfg = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                model=os.path.join(model_dir, "model.onnx"),
                voices=os.path.join(model_dir, "voices.bin"),
                tokens=os.path.join(model_dir, "tokens.txt"),
                data_dir=os.path.join(model_dir, "espeak-ng-data"),
                dict_dir=os.path.join(model_dir, "dict"),
                lexicon=os.path.join(model_dir, "lexicon-us-en.txt") + "," + os.path.join(model_dir, "lexicon-zh.txt"),
            ),
            provider="cpu",
            num_threads=4,
        ),
        max_num_sentences=1,
    )
    tts = sherpa_onnx.OfflineTts(cfg)
    load_ms = round((time.perf_counter() - t0) * 1000, 1)
    sys.stdout.write(json.dumps({"ready": True, "loadMs": load_ms, "sampleRate": tts.sample_rate, "speakers": tts.num_speakers}) + "\n")
    sys.stdout.flush()

    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            text = str(req.get("text") or "").strip()
            sid = int(req.get("sid", 45))
            speed = float(req.get("speed", 1.0))
            out_path = str(req.get("out") or "")
            if not text or not out_path:
                raise ValueError("missing text or out path")
            # Normalize Traditional Chinese -> Simplified for Kokoro zh lexicon & clean OOV tilde
            norm = text.replace("～", "，").replace("~", "，").replace("…", "，")
            if cc is not None:
                norm = cc.convert(norm)
            ts = time.perf_counter()
            audio = tts.generate(norm, sid=sid, speed=max(0.65, min(1.5, speed)))
            sf.write(out_path, audio.samples, audio.sample_rate, subtype="PCM_16")
            gen_ms = round((time.perf_counter() - ts) * 1000, 1)
            dur = round(len(audio.samples) / max(1, audio.sample_rate), 2)
            sys.stdout.write(json.dumps({"id": req_id, "ok": True, "ms": gen_ms, "dur": dur, "sr": audio.sample_rate}) + "\n")
            sys.stdout.flush()
        except Exception as e:
            sys.stdout.write(json.dumps({"id": req_id, "ok": False, "error": str(e), "trace": traceback.format_exc()[-400:]}) + "\n")
            sys.stdout.flush()

if __name__ == "__main__":
    main()
