"""Run from this folder after installing the narrator requirements."""
import json
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "narrator"))
from narrate import load_voice, speak

engine = load_voice()
for i, scene in enumerate(json.loads(Path("script.json").read_text(encoding="utf-8"))):
    for j, line in enumerate(scene):
        samples, rate = speak(engine, line)
        assert rate == 24000
        np.save(f"{i}-{j}.npy", samples)
