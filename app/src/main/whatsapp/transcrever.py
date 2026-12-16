"""Local speech-to-text worker for WhatsApp voice notes in the Elite Ecosystem (faster-whisper, runs on this PC).
Ported from the Agent Floor (server/transcribe.py).

Protocol: one JSON object per line on stdin {"id": "...", "path": "C:/.../audio.webm"},
one JSON object per line on stdout {"id": "...", "text": "..."} or {"id": "...", "error": "..."}.
The model is loaded once and kept warm. Prints {"ready": true, "model": "..."} when loaded.
"""
import glob
import json
import os
import sys
import site

# CUDA libraries (cuBLAS, cuDNN) come from the nvidia-* pip wheels; make Windows find them.
for base in [*site.getsitepackages(), site.getusersitepackages()]:
    for bin_dir in glob.glob(os.path.join(base, "nvidia", "*", "bin")):
        try:
            os.add_dll_directory(bin_dir)
        except (OSError, AttributeError):
            pass
        os.environ["PATH"] = bin_dir + os.pathsep + os.environ.get("PATH", "")

from faster_whisper import WhisperModel

HUB = os.path.join(os.path.expanduser("~"), ".cache", "huggingface", "hub")
CANDIDATES = [
    "models--mobiuslabsgmbh--faster-whisper-large-v3-turbo",
    "models--Systran--faster-whisper-large-v3",
    "models--Systran--faster-whisper-medium",
    "models--Systran--faster-whisper-small",
]


def local_model():
    for name in CANDIDATES:
        snaps = os.path.join(HUB, name, "snapshots")
        if os.path.isdir(snaps):
            for snap in sorted(os.listdir(snaps), reverse=True):
                path = os.path.join(snaps, snap)
                if os.path.isfile(os.path.join(path, "model.bin")):
                    return path, name.split("--")[-1]
    return "small", "small"


def works(model):
    """A one-second silent clip: fails fast if the GPU libraries are missing."""
    import numpy as np
    try:
        list(model.transcribe(np.zeros(16000, dtype="float32"), language="pt")[0])
        return True
    except Exception:
        return False


def load():
    path, name = local_model()
    try:
        model = WhisperModel(path, device="cuda", compute_type="float16")
        if works(model):
            return model, f"{name} (GPU)"
    except Exception:
        pass
    return WhisperModel(path, device="cpu", compute_type="int8"), f"{name} (CPU)"


PROMPT = "Português de Portugal. Elite Agency, imobiliário, reels, consultores, CRM."
CALL_PROMPT = (
    "Português de Portugal. Chamada de vendas da Elite Agency com um consultor imobiliário: "
    "angariações, escrituras, comissão, proprietários, KW, RE/MAX, Century 21, Instagram, reels."
)


def send(obj):
    # ASCII-only JSON: with -E the Windows console code page (cp1252) mangled accents
    # ("É" reached Node as U+FFFD). Escaped \u sequences survive any stdout encoding.
    sys.stdout.write(json.dumps(obj, ensure_ascii=True) + "\n")
    sys.stdout.flush()


def segments_mode(model, rid, req):
    """Recorded calls (Agência -> Chamadas -> Gravar): one track per speaker, with timestamps and progress."""
    segments, info = model.transcribe(
        req["path"],
        language=req.get("language") or "pt",
        vad_filter=True,
        beam_size=5,
        # Long recordings: carrying text over makes Whisper loop on silence.
        condition_on_previous_text=False,
        initial_prompt=CALL_PROMPT,
    )
    total = float(getattr(info, "duration", 0) or 0)
    out, last = [], -1
    for seg in segments:
        out.append({"s": round(seg.start, 2), "e": round(seg.end, 2), "t": seg.text.strip()})
        if total > 0:
            pct = int(min(99, seg.end / total * 100))
            if pct >= last + 5:
                last = pct
                send({"id": rid, "progress": pct})
    send({"id": rid, "segments": out})


def main():
    model, name = load()
    send({"ready": True, "model": name})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except ValueError:
            continue
        rid = req.get("id")
        if req.get("mode") == "segments":
            try:
                segments_mode(model, rid, req)
            except Exception as exc:
                send({"id": rid, "error": str(exc)[:300]})
            continue
        try:
            call = req.get("mode") == "call"
            segments, _info = model.transcribe(
                req["path"],
                language=req.get("language") or "pt",
                vad_filter=True,
                # Sales calls: short live chunks, so speed beats the last bit of accuracy.
                beam_size=1 if call else 5,
                condition_on_previous_text=not call,
                initial_prompt=CALL_PROMPT if call else PROMPT,
            )
            text = " ".join(s.text.strip() for s in segments).strip()
            send({"id": rid, "text": text})
        except Exception as exc:  # report and keep serving
            send({"id": rid, "error": str(exc)[:300]})


if __name__ == "__main__":
    main()
