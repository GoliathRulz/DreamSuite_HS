# DreamSuite narrator

Copy this directory to reuse the English narrator in another project. This is an optional production tool, separate from the Studio app. The voice profile is included. The first run fetches the 88 MiB Kokoro engine once and checks its SHA-256 before loading it.

From this directory with Python 3.12 in a virtual environment, run

```sh
python -m pip install -r requirements.txt
python narrate.py sample.txt preview.wav
python narrate.py my-script.txt narration.wav
```

Use UTF-8 text, one phrase per line. Each line adds a quarter-second pause. Choose an unused WAV filename. Output is mono 24 kHz, 16-bit PCM. The preset uses af_heart, en-us and speed 0.99. It expands GitHub and RHE for speech.

## Pronunciation rules

Keep the original spelling in scripts and captions. Always call speak() from narrate.py. It synthesizes "Dream" and "Suite" separately with a 145 ms gap, and says "AI" as the two letter names "ay" and "eye" with a 135 ms gap. It also accepts "Dream Suite", "A.I." and "A I". It trims excess model silence at those joins. Listen to sample.txt after any engine or profile change. Keep this preset for the overview series.

## Offline recovery

Back up the [engine](https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx) from ~/.cache/dreamsuite-narrator/ alongside this folder. Place kokoro-v1.0.int8.onnx next to narrate.py or use --model PATH with a matching copy, including the original kokoro.onnx from the Tower. No download is needed with this file and the dependencies installed. Changing a single byte will cause verification to fail.

Model SHA-256 is 6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb.

The included heart.npz is the unchanged af_heart array extracted and repackaged from [voices-v1.0.bin](https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin). Original bundle SHA-256 is bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d. [Kokoro-82M by hexgrad](https://huggingface.co/hexgrad/Kokoro-82M) uses the [Apache 2.0 license](LICENSE-Kokoro.txt). The ONNX distribution is by thewh1teagle.
