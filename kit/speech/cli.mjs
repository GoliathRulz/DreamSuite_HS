#!/usr/bin/env node
// Flow: Dispatch the requested offline speech operation and report the result.
// Works with: ./fetch.mjs.
// harness/speech/cli.mjs - `npm run harness:speech -- <command>`: offline text to speech for the project's apps,
// tests and walkthroughs (README.md).
//
//   install              download the pinned engine (about 470 MB) and check every file
//   check                check every installed file against pins.json
//   say "text" [--out f] speak a text into a WAV file (default speech.wav)
//   where                print where the engine lives and how big the download is
import fs from 'node:fs';
import { install, verify, installedDir, root, downloadSize, platform } from './fetch.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const opt = (n, d) => { const i = rest.indexOf('--' + n); return i >= 0 ? rest[i + 1] : d; };
try {
  if (cmd === 'install') {
    console.log(`Installing the speech engine into ${root()} (about ${Math.round(downloadSize() / 1e6)} MB to download).`);
    let shown = '';
    const dir = await install({ say: (step, pct) => { const line = `${String(pct).padStart(3)}%  ${step}`; if (line !== shown) { shown = line; process.stdout.write(line + '\r'); } } });
    console.log(`\nInstalled and checked: ${dir}`);
  } else if (cmd === 'check') {
    verify(installedDir());
    console.log(`ok: every speech file matches pins.json (${installedDir()})`);
  } else if (cmd === 'say') {
    const text = rest.filter((x, i) => !x.startsWith('--') && rest[i - 1] !== '--out').join(' ').trim();
    if (!text) throw new Error('say what? npm run harness:speech -- say "Hello there." --out hello.wav');
    const { openSpeaker, wav } = await import('./engine.mjs');
    const s = await openSpeaker();
    const pcm = await s.say(text);
    const out = opt('out', 'speech.wav');
    fs.writeFileSync(out, wav(pcm));
    await s.close();
    console.log(`wrote ${out} (${(pcm.length / 2 / 24000).toFixed(1)} s)`);
  } else if (cmd === 'where') {
    console.log(`platform ${platform() || 'not pinned'}; folder ${installedDir()}; download ${Math.round(downloadSize() / 1e6)} MB`);
  } else {
    console.log('usage: npm run harness:speech -- install | check | say "text" [--out file.wav] | where');
    process.exitCode = cmd ? 2 : 0;
  }
} catch (e) {
  console.error(`harness:speech: ${e.message}`);
  process.exitCode = 1;
}
