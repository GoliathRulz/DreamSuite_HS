# Echo Circuit | Intro to DreamSuite Harness Studio

This fictional game illustrates Reactive Harness Engineering (RHE). Prompt engineering describes the desired behavior. A team using RHE can keep a rule, attach repeatable checks, and rerun them when related code changes. The race is an illustration of the workflow, not a recording of the Phase 0 application.

The racer must get one boost per gate per lap. Rewinding and crossing again must leave the count at one. Starting a new lap must make the boost available again. Both checks matter because disabling rewards would also stop the exploit.

## Rebuild

Use a clean working copy. Install the [narrator](../../tools/narrator/README.md) dependencies, Pillow 13.0.0 and FFmpeg with libx264 on PATH. Use Windows system fonts or the Linux font paths in film.py. From this directory run

```sh
python voice.py
python mix.py
python film.py preview
python film.py
```

The output is DreamSuite-Intro.mp4 with optional English captions. Generated files are overwritten on rebuild. Edit script.json for narration, mix.py for music and timing, and film.py for visuals. Keep the same phrase counts or adjust animation cues. Review the preview sheet and playback before replacing the published MP4.


## Echo Circuit intro and spokeswoman voice

[Watch the corrected intro](../dreamsuite-intro.mp4) · [Listen to the soundtrack](../dreamsuite-intro.mp3) · [Download the voice kit](../DreamSuite-Voice-Kit.zip)

The MP4 includes selectable English captions. The MP3 includes the music. For new narration, extract the ZIP and follow its README with Python 3.12. The first run downloads and verifies the 88 MiB Kokoro model. Keep the model in the cache for offline use.

The af_heart preset separates “Dream” and “Suite” by 145 ms and the letters in “AI” by 135 ms. Use the original spelling in scripts and captions.
