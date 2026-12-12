# Speech: offline text to speech for your apps

An optional part of the kit. It gives a project one good open source voice that runs on the machine, with no network
and no key once installed: for an app that talks, a spoken walkthrough, a narrated test report, or checking what a
screen reader would say. Nothing downloads until you run the install.

| Part | Licence |
|---|---|
| Kokoro 82M v1.0 model, full precision (`kokoro-v1.0.onnx`, 325 MB), voice `af_heart` | Apache 2.0 (published by kokoro-onnx, MIT) |
| ONNX Runtime 1.31.1 for Node (`onnxruntime-node`, `onnxruntime-common`), CPU only | MIT |
| phonemizer 1.2.1, words to sounds | Apache 2.0, carrying eSpeak NG (GPL-3.0-or-later; source at github.com/espeak-ng/espeak-ng) |

`DirectML.dll` and `dxcompiler.dll` from the ONNX Runtime package are not kept: they are under Microsoft licences, not
open source, and the CPU runtime does not load them. eSpeak NG is GPL: it runs as part of your Node process from the
installed folder; if you ship an app that bundles it, ship its licence and point to its source.

## Use it

```
npm run harness:speech -- install                 # about 470 MB once, every file checked
npm run harness:speech -- say "Hello there." --out hello.wav
npm run harness:speech -- check                   # every installed file against pins.json
```

From code (Node 20 or later):

```js
import { openSpeaker, wav } from './harness/speech/engine.mjs';
const speaker = await openSpeaker();               // checks every file, loads the model (about 1 s)
const pcm = await speaker.say('Your build is green.');   // 16-bit mono at 24 kHz
fs.writeFileSync('green.wav', wav(pcm));
await speaker.close();
```

The voice is the kit's standard: `af_heart` at speed 0.94. On a 4-core machine it speaks about 3.8 times faster than
real time and uses about 800 MB of memory while loaded. Speak a sentence at a time to start playing sooner.

## Where it lives

`SPEECH_DIR` if set, else `%LOCALAPPDATA%\harness-speech` on Windows or `~/.cache/harness-speech`: never in the
repository. On Windows the runtime needs the Microsoft Visual C++ runtime (x64), which most machines already have.

## How it stays safe

- `pins.json` names every address, size and SHA-256 and the SHA-256 of every kept file for each platform (Windows x64
  and Linux x64 today). A download is refused past its pinned size, off its hosts (GitHub release files and the npm
  registry, HTTPS only) or on a hash mismatch, before it is opened. No package install script runs.
- Only the pinned files are kept; the folder is built aside, checked in full, then moved into place. `openSpeaker`
  checks every file again before it loads anything.
- In an app, run the engine in a process of its own with Node's permission model, so it can read only its folder:
  `node --permission --allow-fs-read=<folder> --allow-addons ...` (ONNX Runtime is a native add-on, which is why only
  the pinned, hash-checked build may load).
- Pass it text only, and cap the length.

## Same voice as the Python tools

The steps follow kokoro-onnx 0.6.1, the Python package many voice scripts use, so the same text gives the same sound:
punctuation kept and quotes and brackets read in context, batches of at most 510 phonemes cut at a sentence, a clause,
then a word, silence trimmed 60 dB under the loudest frame, short pauses between batches. Checked against it: the same
phonemes on 452 sentences, the same model output to 3e-5.

## Moving a pin

Change `SOURCES` in `pins.mjs` and run `node harness/speech/pins.mjs` (it downloads each source, checks it and writes
`pins.json` with every kept file's SHA-256), run `npm run harness:selftest`, then `install`, `check` and `say` on each
platform.
