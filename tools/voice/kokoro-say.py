# Flow: check the model hashes, then speak each line of the script with af_heart at 0.94 into a WAV file.
# Works with: tools/samantha-voice.mjs.
"""Narration in the standard voice (docs/VOICE-STANDARD.md).

Reads a plain text script (paragraphs separated by a blank line), speaks each paragraph with Kokoro
(offline, nothing leaves the machine) and writes one WAV with a pause between paragraphs. Prints the
start and end second of every paragraph, so a film can cut its scenes to the voice.

  python tools/voice/kokoro-say.py --models <folder> --in script.txt --out voice.wav
         [--voice af_heart] [--speed 0.94] [--gap 0.85] [--lead 0.4]

<folder> holds kokoro-v1.0.onnx and voices-v1.0.bin (the standard's section 3). Run it in its own
virtual environment with `pip install kokoro-onnx soundfile`, and with python -I.
"""
import argparse
import json
import os
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

p = argparse.ArgumentParser()
p.add_argument('--models', required=True)
p.add_argument('--in', dest='src', required=True)
p.add_argument('--out', required=True)
p.add_argument('--voice', default='af_heart')
p.add_argument('--speed', type=float, default=0.94)
p.add_argument('--gap', type=float, default=0.85)
p.add_argument('--lead', type=float, default=0.4)
a = p.parse_args()

k = Kokoro(os.path.join(a.models, 'kokoro-v1.0.onnx'), os.path.join(a.models, 'voices-v1.0.bin'))
with open(a.src, encoding='utf-8') as f:
    paras = [x.strip() for x in f.read().split('\n\n') if x.strip()]
if not paras:
    sys.exit('kokoro-say: the script has no paragraphs')

sr = 24000
parts = [np.zeros(int(sr * a.lead), dtype=np.float32)]
t = a.lead
marks = []
for para in paras:
    audio, sr = k.create(para, voice=a.voice, speed=a.speed, lang='en-us')
    marks.append([round(t, 2), round(t + len(audio) / sr, 2)])
    parts.append(audio.astype(np.float32))
    t += len(audio) / sr
    parts.append(np.zeros(int(sr * a.gap), dtype=np.float32))
    t += a.gap
x = np.concatenate(parts)
sf.write(a.out, x, sr)
print(json.dumps({'out': a.out, 'seconds': round(len(x) / sr, 1), 'paragraphs': marks}))
