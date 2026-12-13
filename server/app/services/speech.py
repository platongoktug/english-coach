"""Optional server-side speech: faster-whisper (MIT) for STT and Piper for TTS.

Both are off by default. The web app falls back to the browser's built-in speech
recognition and speech synthesis when they are not configured.
"""

from __future__ import annotations

import shlex
import subprocess
import tempfile
import threading
from pathlib import Path

from .. import config


class SpeechUnavailable(RuntimeError):
    pass


_model = None
_lock = threading.Lock()


def stt_available() -> bool:
    if not config.settings.whisper_model:
        return False
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        return False
    return True


def tts_available() -> bool:
    return bool(config.settings.piper_voice) and Path(config.settings.piper_voice).exists()


def _whisper():
    global _model
    if not stt_available():
        raise SpeechUnavailable("Sunucu tarafı konuşma tanıma kapalı (WHISPER_MODEL).")
    with _lock:
        if _model is None:
            from faster_whisper import WhisperModel

            _model = WhisperModel(config.settings.whisper_model, device=config.settings.whisper_device, compute_type="int8")
    return _model


def transcribe(audio: bytes, suffix: str = ".webm") -> dict:
    model = _whisper()
    with tempfile.NamedTemporaryFile(suffix=suffix) as f:
        f.write(audio)
        f.flush()
        segments, info = model.transcribe(f.name, language="en", word_timestamps=True, vad_filter=True)
        words, text_parts = [], []
        for seg in segments:
            text_parts.append(seg.text)
            for w in seg.words or []:
                words.append({"word": w.word.strip(), "start": round(w.start, 2), "end": round(w.end, 2),
                              "probability": round(w.probability, 3)})
    low = [w["word"].strip(".,!?").lower() for w in words if w["probability"] < 0.55]
    return {"text": " ".join(t.strip() for t in text_parts).strip(), "words": words, "low_confidence": low,
            "duration": round(getattr(info, "duration", 0.0), 2)}


def synthesize(text: str) -> bytes:
    if not tts_available():
        raise SpeechUnavailable("Sunucu tarafı seslendirme kapalı (PIPER_VOICE).")
    text = text.strip()[:1500]
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "out.wav"
        cmd = config.settings.piper_cmd.format(voice=shlex.quote(config.settings.piper_voice), out=shlex.quote(str(out)))
        try:
            subprocess.run(shlex.split(cmd), input=text.encode(), check=True, timeout=60, capture_output=True)
        except (subprocess.SubprocessError, FileNotFoundError) as e:
            raise SpeechUnavailable(f"Piper çalıştırılamadı: {e.__class__.__name__}") from e
        return out.read_bytes()
