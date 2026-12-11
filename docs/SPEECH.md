# Samantha's speech engine

Goliath, 2026-12-11: "Can we put a speech model and engine in the app that is open source and sounds good?", then
"let's go full. That way folks have full capabilities." The engine is an optional part: nothing is downloaded until the
person turns it on in Settings.

## What it is

- **Model:** Kokoro 82M v1.0, full precision (`kokoro-v1.0.onnx`, 325 MB), voice `af_heart`, speed 0.94: the standard
  voice (SOTC `docs/VOICE-STANDARD.md`). Apache 2.0. Downloaded from the kokoro-onnx project's GitHub release
  `model-files-v1.0` (kokoro-onnx is MIT). Only `af_heart.npy` is kept from the voices file.
- **Runtime:** ONNX Runtime 1.31.1 for Node (`onnxruntime-node`, `onnxruntime-common`), MIT, CPU only. `DirectML.dll`
  and `dxcompiler.dll` are left out: they are under Microsoft licences, not open source, and `onnxruntime.dll` does not
  import DirectML at load (checked with `objdump -p`; the Windows run of the `build` workflow with `speech` ticked confirms it).
- **Words to sounds:** phonemizer 1.2.1 (Apache 2.0), which carries eSpeak NG built to WebAssembly. eSpeak NG is
  GPL-3.0-or-later; its source is at https://github.com/espeak-ng/espeak-ng and the build's at
  https://github.com/xenova/phonemizer.js. It runs as part of a separate Node process; it is not linked into the app.
- **The app's part:** `src-tauri/engine/speak.mjs` (compiled in) and `src-tauri/src/speech.rs`.

## Same voice as the recorded clips

The steps follow kokoro-onnx 0.6.1, which recorded the clips (`tools/samantha-voice.mjs` via `tools/voice/kokoro-say.py`):
punctuation kept and quotes and brackets read in context (phonemizer 3.6 rules), batches of at most 510 phonemes cut at
a sentence, a clause, then a word, silence trimmed 60 dB under the loudest frame, 0.25 s after a sentence and 0.1 s after
a clause between batches. Checked 2026-12-11 in the cloud: the phonemes of all 452 help lines match kokoro-onnx's
exactly (this eSpeak NG build writes "or" as `oːɹ` where kokoro-onnx's writes `ɔːɹ`, so the engine maps it); the model's
output matches to 3e-5 on a 16-bit scale; a whole line, trimmed, comes out the same 115,200 samples.

## Size and speed

About 470 MB to download, about 420 MB on disk (Windows). On a 4-core cloud machine the model loads in about 1 s and
speaks about 3.8 times faster than real time, using about 800 MB of memory. The chat makes the next sentence while the
one before plays. The engine stops after 10 minutes with nothing said.

## Security

See the two speech rows in `docs/THREAT-MODEL.md`: pinned addresses, sizes and hashes; nothing from the page but text;
Node's permission model (read only its folder); every file checked again before the first start in each run.

## Moving a pin

Change `SOURCES` in `tools/speech-pins.mjs`, run it, run `npm test`, then run the `build` workflow with `speech` ticked.
