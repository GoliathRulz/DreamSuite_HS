// playtest/dream-street.mjs - The play tester's harness for {{NAME}} (the kit's play tester,
// harness/playtest/README.md). It plays the game like the kit's explorer does (every screen, every control) and reads
// the game's own numbers for the Play tester charts: the level, the score, what is found, what is left and the misses.
// It only reads them (window.dreamStreet, a copy the game keeps for this), never writes the game's state.
// Flow: `npm run playtest:game` -> the kit's play.mjs loads this file; observe() reads the numbers each tick and
// metrics() hands them to the charts.
// Works with: harness/playtest/explorer.mjs (the kit), src/game.js (keeps window.dreamStreet), adaptive.config.mjs.
import { Explorer } from '../harness/playtest/explorer.mjs';

// The numbers a play test reads from the game.
const NUMBERS = ['level', 'score', 'found', 'left', 'misses'];

// Dream Street's harness: the kit's explorer, plus the game's own numbers.
class DreamStreet extends Explorer {
  // Reads what the explorer sees, then the game's numbers (0 until a level is playing).
  async observe(game) {
    const obs = await super.observe(game);
    const n = await game.eval('window.dreamStreet ? JSON.stringify(window.dreamStreet) : "{}"');
    let v;
    try {
      v = JSON.parse(String(n || '{}'));
    } catch {
      v = {};
    }
    for (const k of NUMBERS) obs[k] = Number.isFinite(Number(v[k])) ? Number(v[k]) : 0;
    return obs;
  }

  // The numbers the Play tester charts, once a second.
  metrics(obs) {
    return Object.fromEntries(NUMBERS.map((k) => [k, obs[k] || 0]));
  }
}

// The kit calls this to get the harness for a run.
export function harness(o) {
  return new DreamStreet({
    startPath: o.startPath,
    kind: o.kind === 'explore' ? 'explore' : 'test',
    notes: o.notes,
    log: o.log,
  });
}
