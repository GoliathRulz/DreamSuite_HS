"""Standalone DreamSuite narrator. No Studio runtime dependencies."""
import argparse
import hashlib
from pathlib import Path
import re
import shutil
import tempfile
import urllib.request
import wave

import numpy as np
import onnxruntime as rt
from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent
PROFILE = HERE / "heart.npz"
MODEL = "kokoro-v1.0.int8.onnx"
URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/" + MODEL
CACHE = Path.home() / ".cache" / "dreamsuite-narrator" / MODEL
SHA = "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"


def verify(path, expected):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError(f"Invalid checksum for {path}")


def load_voice(model=None):
    verify(PROFILE, "d7958b8ef6d2190696c586158fd37c9ec5ec5c7fc268c21d0a6266af2c153242")
    path = model or (HERE / MODEL if (HERE / MODEL).is_file() else CACHE)
    if model is None and not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            temp = Path(folder) / MODEL
            with urllib.request.urlopen(URL, timeout=120) as src, temp.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            verify(temp, SHA)
            temp.replace(path)
    verify(path, SHA)
    opts = rt.SessionOptions()
    opts.intra_op_num_threads = 4
    session = rt.InferenceSession(str(path), sess_options=opts, providers=["CPUExecutionProvider"])
    return Kokoro.from_session(session, str(PROFILE))


# Separate the two parts at synthesis time. Spaces alone can be normalized away.
TERMS = re.compile(r"\b(?:(?i:dream\s*suite)|A(?:\.\s*|\s+)?I)\b")
PRONUNCIATIONS = {
    "brand": ("dɹˈiːm", "swˈiːt", 145),
    "letters": ("ˈeɪ", "ˈaɪ", 135),
}


def chunks(engine, text):
    """Yield phonemes and the minimum following pause in milliseconds."""
    text = text.replace("GitHub", "Git Hub")
    text = re.sub(r"\bRHE\b", "R H E", text)
    start, carry = 0, ""
    for term in TERMS.finditer(text):
        key = "brand" if term[0].lower().startswith("dream") else "letters"
        first, carry_next, pause = PRONUNCIATIONS[key]
        prefix = text[start:term.start()].strip()
        phones = engine.tokenizer.phonemize(prefix, "en-us") if prefix else ""
        yield " ".join(filter(None, [carry, phones, first])), pause
        start, carry = term.end(), carry_next
    tail = text[start:].strip()
    phones = engine.tokenizer.phonemize(tail, "en-us") if tail else ""
    sep = "" if phones.startswith((".", ",", "!", "?", ":", ";")) else " "
    yield (carry + sep + phones).strip(), 0


def speak(engine, text):
    parts = []
    for phones, gap in chunks(engine, text):
        samples, rate = engine.create(phones, voice="af_heart", speed=0.99,
                                      lang="en-us", is_phonemes=True)
        # Remove model padding only at internal joins. Keep a small guard
        # on both sides so quiet consonants survive the cut.
        active = np.flatnonzero(np.abs(samples) > 0.002)
        if active.size:
            margin = round(rate * 0.012)
            lo = max(0, active[0] - margin) if parts else 0
            hi = active[-1] + margin if gap else len(samples)
            samples = samples[lo:hi]
        parts.append(samples)
        if gap:
            parts.append(np.zeros(round(rate * gap / 1000), dtype=samples.dtype))
    return np.concatenate(parts), rate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("script", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--model", type=Path)
    args = parser.parse_args()
    lines = args.script.read_text(encoding="utf-8-sig").strip().splitlines()
    if not lines:
        parser.error("Supply at least one line of narration.")
    engine = load_voice(args.model)
    with args.output.open("xb") as stream, wave.open(stream, "wb") as out:
        out.setparams((1, 2, 24000, 0, "NONE", ""))
        for line in lines:
            if line.strip():
                samples, rate = speak(engine, line)
                if rate != 24000:
                    raise ValueError("Unexpected sample rate")
                out.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
            out.writeframes(bytes(12000))


if __name__ == "__main__":
    main()
