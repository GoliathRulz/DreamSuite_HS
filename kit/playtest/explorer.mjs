// Flow: Inspect available controls and offer safe actions for the next move.
// Works with: ./contract.mjs, ./engine.mjs.
// harness/playtest/explorer.mjs - THE EXPLORER: the harness every project gets with no code of its own. It opens every
// screen it can reach and presses every control on it, the way a person play-testing by hand would, and keeps what
// went wrong. A project's own harness (a module named with --harness) adds goals, claims and metrics.
//
// MOVES. Every control the page shows (game.look(): buttons, links inside the game, tabs, toggles) is a move named
// by its
// label ("press_how_to_play"), so what the picker learns about it carries to the next run. A big canvas (a Phaser game)
// adds nine taps on a 3 x 3 grid of it. Escape (first when a dialog is open), Enter and Space are moves too, ranked
// low.
// A move worked when the screen changed: its words (screenKey), its picture (6 or more of 64 bits), its address, or a
// new problem. Skipped on purpose: anything that signs out, removes an account, deletes, resets progress, pays money,
// connects a wallet or mints; links to other sites and new windows; links out of the game's own folder (a door out is
// pressed, and the run comes back with return_to_game).
//
// WHAT IT KEEPS (for report.mjs): every screen it saw (its headings, when, and a picture of the first visit), every
// press whose middle was under something else, and with kind "test" the size walk's rules on each new screen
// (harness/adaptive/adaptive-scan.js: text too small, controls too small, off the screen, under the camera,
// overlaps). It ends "done" when 40 moves in a row found no
// new screen, or at the run's time.
import { Harness, Option, Status, Result } from './contract.mjs';
import { pictureDistance } from './engine.mjs';

// Actions avoided during automated exploration.
const RISKY = /\b(sign ?out|log ?out|remove (my )?account|delete|erase|forget me|reset|start over|wipe|pay|payment|checkout|stripe|wallet|mint|unsubscribe)\b/i;
// Retry budget before choosing another action.
const PATIENCE = 40;
// Visual change needed to count as progress.
const VIS_CHANGE = 6;

const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

export class Explorer extends Harness {
  /**
   * startPath: the game's page ('/play/'); folder: the part of the site that is the game (default: its first folder,
   * '/play/'; a page at the top, '/game.html', is its own); kind: 'explore' or 'test'; notes: the game's notes from
   * memory.mjs (updated in place); log(line): progress lines.
   */
  constructor({ startPath, folder = null, kind = 'explore', notes = null, log = () => {} }) {
    super();
    this.goal = kind === 'test' ? 'open every screen, press every control and measure each new screen' : 'open every screen and press every control';
    this.kind = kind;
    this.startPath = startPath;
    this.folder = folder || (/^\/[^/]+\//.exec(startPath) || [startPath])[0];
    this.notes = notes || { runs: 0, screens: {}, dead: {} };
    this.log = log;
    this.tempo = 0;            // decide when a press ends or the screen changes: a press is short
    this.tickHz = 6;
    this.stallSeconds = 60;
    this.stepSeconds = 0;
    this.screens = new Map();  // this run's screens: key -> { heads, path, t, shot, layout }
    this.covered = [];         // presses whose middle was under something else
    this.moveCount = 0;
    this.lastNew = 0;
  }

  async setup(game) { await game.settle(8000, 800); }

  inGame(look) { return !!look && (look.path === this.startPath || look.path.startsWith(this.folder)); }

  async observe(game) {
    this.origin = game.origin;
    const sig = await game.signature();
    const look = sig.look || { path: '', hash: '', heads: [], controls: [], dialogs: [], canvas: null };
    const key = sig.dom;
    if (!this.screens.has(key) && this.inGame(look) && !game.offSite) {
      const entry = { heads: look.heads.slice(0, 3), dialogs: look.dialogs.slice(0, 2), path: look.path, t: game.t, shot: null, layout: null };
      this.screens.set(key, entry);
      this.lastNew = this.moveCount;
      const book = this.notes.screens[key] || (this.notes.screens[key] = { first: new Date().toISOString(), heads: entry.heads, path: entry.path, seen: 0 });
      book.seen++; book.last = new Date().toISOString();
      await game.brokenPictures();
      if (this.kind === 'test') entry.layout = await game.layout();
      entry.shot = await game.shot((entry.heads[0] || entry.dialogs[0] || look.path || 'screen'));
      this.log(`  new screen ${key}: ${entry.heads[0] || entry.dialogs[0] || look.title || look.path}`);
    }
    return {
      screen: key, path: look.path, heads: look.heads.slice(0, 3), dialogs: look.dialogs.length, controls: look.controls.length,
      canvas: !!look.canvas, offPath: game.offSite || !this.inGame(look), problems: game.problems.length,
      _look: look, _vis: sig.vis,
    };
  }

  situation(obs) { return obs.screen; }

  changed(b, a) {
    return b.screen !== a.screen || b.path !== a.path || a.problems > b.problems || pictureDistance(b._vis, a._vis) >= VIS_CHANGE;
  }

  press(name, description, facts, act) {
    const self = this;
    return new Option({
      name, description, facts, maxSeconds: 15,
      effect: (b, a) => self.changed(b, a),
      run: async function* (game) {
        self.moveCount++;
        const r = await act(game);
        yield;
        await game.settle(1500, 250);
        if (r instanceof Result && /under/.test(r.why) && self.covered.length < 40) self.covered.push({ move: name, label: facts.label || name, why: r.why, size: game.size.id });
        return r;
      },
    });
  }

  options(obs) {
    const look = obs._look;
    if (obs.offPath) {
      const start = this.startPath;
      return [new Option({ name: 'return_to_game', description: 'Go back to the game\'s page', urgent: true, maxSeconds: 30,
        effect: (b, a) => !a.offPath, run: async function* (game) { yield; await game.goto(start); return Result.ok('back'); } })];
    }
    const out = [];
    const used = new Map();
    const origin = this.origin;
    for (const c of look.controls) {
      if (!c.label || RISKY.test(c.label) || c.target === '_blank') continue;
      if (c.href) {
        let u = null;
        try { u = new URL(c.href); } catch (err) { continue; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;   // mailto:, javascript: and the like
        if (origin && u.origin !== origin) continue;                        // another site
        const sameDoc = u.pathname === obs.path && u.hash;
        if (!sameDoc && !(u.pathname === this.startPath || u.pathname.startsWith(this.folder))) continue;
      }
      const base = 'press_' + (slug(c.label) || slug(c.kind));
      const n = (used.get(base) || 0) + 1;
      used.set(base, n);
      const name = n === 1 ? base : base + '_' + n;
      out.push(this.press(name, 'Press "' + c.label + '"', { label: c.label, kind: c.kind, priority: c.onScreen ? 0 : -1 }, (game) => game.click(c.id)));
    }
    if (look.canvas) {
      const few = out.length < 3;
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
        const x = look.canvas.x + look.canvas.w * (q + 0.5) / 3, y = look.canvas.y + look.canvas.h * (r + 0.5) / 3;
        out.push(this.press(`tap_canvas_${r + 1}_${q + 1}`, `Tap the game's picture, row ${r + 1}, column ${q + 1}`, { label: `canvas ${r + 1},${q + 1}`, priority: few ? 0 : -1 },
          async (game) => { await game.tap(x, y); return Result.ok('tapped'); }));
      }
    }
    out.push(this.press('press_key_escape', 'Press Escape', { label: 'Escape', priority: obs.dialogs ? 1 : -2 }, async (game) => { await game.press('Escape'); return Result.ok('pressed'); }));
    out.push(this.press('press_key_enter', 'Press Enter', { label: 'Enter', priority: -3 }, async (game) => { await game.press('Enter'); return Result.ok('pressed'); }));
    if (look.canvas) out.push(this.press('press_key_space', 'Press Space', { label: 'Space', priority: -2 }, async (game) => { await game.press('Space'); return Result.ok('pressed'); }));
    return out;
  }

  status() {
    if (this.moveCount - this.lastNew >= PATIENCE) return Status.done('explored: ' + PATIENCE + ' moves in a row found no new screen');
    return Status.running();
  }
}
