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

export function harness(o) { return new CoinExplorer({ startPath: o.startPath, kind: o.kind === 'explore' ? 'explore' : 'test', notes: o.notes, log: o.log }); }
