// Flow: Expose the sample game actions and measurements to the playtest runtime.
// Works with: ../explorer.mjs.
// The selftest's own harness: the explorer, plus the game's coins as a metric (what a project's harness adds).
import { Explorer } from '../explorer.mjs';

class CoinExplorer extends Explorer {
  async observe(game) {
    const obs = await super.observe(game);
    obs.coins = Number(await game.eval('window.coins || 0').catch(() => 0)) || 0;
    return obs;
  }
  metrics(obs) { return { coins: obs.coins }; }
}

// Create the test adapter for the sample game.
export function harness(o) { return new CoinExplorer({ startPath: o.startPath, kind: o.kind === 'explore' ? 'explore' : 'test', notes: o.notes, log: o.log }); }
