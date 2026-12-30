// Flow: Validate the actions and observations exposed by a game.
// Works with: the playtest runtime and observation history.
// harness/playtest/contract.mjs - THE GAME CONTRACT: what a game's play script (a harness) gives the play tester, and
// what the runtime (runtime.mjs) does with it. The play tester is the kit's own (README.md here).
//
// The shape follows the harness contract of Aura Autopilot by Ramen VR (autopilot/kit/harness.py, Apache License 2.0,
// NOTICE.md here): options are game-meaningful moves with their own facts, a plan is ordered steps read from the game's
// own state, a status says running, done or failed. The code is ours, written for web pages in JavaScript; none of
// theirs is copied, and nothing here asks a paid model anything.
//
// THE LOOP (runtime.mjs):
//   over and over          obs = await harness.observe(game)     the facts that matter, read from the page
// harness.status(obs)                   running, done or failed (the episode ends when not running)
//   at a decision point    harness.options(obs)                  the moves legal now, each with its facts
//                          the picker (picker.mjs) chooses one   from what worked before in this game, on this screen
//   every tick             the chosen move's run() steps once    an async generator: it presses, taps, waits
//
// DESIGN RULES (why a harness works):
// - A move is something a player would call a move (press Start, tap the third crate, buy the cheapest lantern), never
//   a raw key. Offer only moves that are possible now.
// - Every move says what should change when it worked (`effect`), so the picker learns which moves do nothing.
// - Facts are plain words and numbers, computed by code. Keys starting with "_" are kept out of the report.
// - A goal of several things in order is a plan of Steps whose done(obs) reads the game, never which moves ran.
// - A harness acts only through the game object's inputs (game.click, game.tap, game.press, game.type): the player's
//   hands. It never writes the game's state, and it never reaches the live site (the engine refuses it).

/** The kinds of run a request can be (the four prompt kinds Autopilot named, in our words). */
export const KINDS = Object.freeze({
  explore: 'Explore: open every screen and try every control, and say what was found',
  test: 'Test: explore, and also measure every new screen for the layout rules (covered, too small, under the camera)',
  verify: 'Verify: settle one claim about the game, confirmed or denied',
  goal: 'Goal: reach something in the game, achieved or not',
});

/** A move's result: truthy when it worked. why: in words. data: anything the report should keep. */
export class Result {
  constructor(ok, why = '', data = null) { this.ok = !!ok; this.why = String(why || ''); this.data = data; }
  static ok(why, data) { return new Result(true, why, data); }
  static fail(why, data) { return new Result(false, why, data); }
}

// Identifier format for fields exposed by a game.
const NAME = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * One thing the player can do now.
 *   name           letters, digits and _ (lower case), stable from tick to tick: named by its role, never by a count
 *                  that changes as the screen does, so what the picker learned about it carries over
 *   description    what it does, in words, for the report
 *   run            async function* (game, obs): the executor. Yield once per tick; return a Result when finished
 *   facts          facts about it now (its label, where it is). `priority` (a number, default 0) is the harness's own
 *                  hint, added to what the picker learned
 *   interruptible  whether a better pick may stop it midway
 *   urgent         taken at once when offered (an error dialog's OK)
 *   effect         (before, after) -> true, false or null (cannot tell): did it work. Default: the screen changed
 *   maxSeconds     the runtime stops it after this long, and it counts as not working
 */
export class Option {
  constructor({ name, description = '', run, facts = {}, interruptible = true, urgent = false, effect = null, maxSeconds = 20 }) {
    if (!NAME.test(String(name || ''))) throw new Error('an option needs a name of letters, digits and _: ' + JSON.stringify(name));
    if (typeof run !== 'function') throw new Error('option ' + name + ' has no run()');
    Object.assign(this, { name, description: String(description || name), run, facts: facts || {}, interruptible: !!interruptible, urgent: !!urgent, effect, maxSeconds: Number(maxSeconds) || 20 });
  }
}

/**
 * One step of the plan: something the goal needs before the next step.
 *   done      (obs) -> true once achieved, read from the game's own state (a step found done stays done)
 *   options   names of the moves offered while this is the current step; null: every legal move. When none of them
 *             is legal, every legal move is offered (the player is never stranded) and the trace says so
 */
export class Step {
  constructor({ name, description = '', done, options = null }) {
    if (!NAME.test(String(name || ''))) throw new Error('a step needs a name of letters, digits and _: ' + JSON.stringify(name));
    if (typeof done !== 'function') throw new Error('step ' + name + ' has no done()');
    Object.assign(this, { name, description: String(description || name), done, options: Array.isArray(options) ? options.slice() : null });
  }
}

/** How the episode stands. state: running, done (the goal is reached, the claim settled) or failed. */
export class Status {
  constructor(state = 'running', note = '', evidence = {}) {
    if (!['running', 'done', 'failed'].includes(state)) throw new Error('a status is running, done or failed, not ' + state);
    Object.assign(this, { state, note: String(note || ''), evidence: evidence || {} });
  }
  get over() { return this.state !== 'running'; }
  static running(note) { return new Status('running', note); }
  static done(note, evidence) { return new Status('done', note, evidence); }
  static failed(note, evidence) { return new Status('failed', note, evidence); }
}

/**
 * Subclass this for a game. The defaults make a harness that does nothing; explorer.mjs is the one every game gets
 * for free, and a project's own harness (a module named with --harness) adds goals, claims and metrics.
 */
export class Harness {
  constructor() {
    this.goal = '';            // what the run is for, in the game's own words
    this.kind = 'explore';     // one of KINDS
    this.tempo = 1;            // decisions a second while a move runs (0: only when it ends or the moves change)
    this.tickHz = 8;           // ticks a second: observe, then one step of the running move
    this.switchMargin = 0.25;  // how much better another move must score to stop the running one
    this.plan = [];            // Steps, in order; empty: no plan
    this.stallSeconds = 45;    // seconds with no step done and no move working before the run ends as stalled (0: never)
    this.stepSeconds = 150;    // seconds one step may take before the run ends as stalled (0: never)
  }
  /** Once, before the episode: find what the harness works with. */
  async setup(game) {}
  /** Read the game. Keep it to a few reads: it runs every tick. */
  async observe(game) { return {}; }
  /** The situation the picker files what it learns under: a short label of the screen (default obs.screen). */
  situation(obs) { return String((obs && obs.screen) || 'any').slice(0, 80); }
  /** The facts for the report (default: obs without "_" keys). */
  facts(obs) { const out = {}; for (const [k, v] of Object.entries(obs || {})) if (!k.startsWith('_')) out[k] = v; return out; }
  /** The legal moves now. */
  options(obs) { return []; }
  status(obs) { return new Status(); }
  /**
   * Optional: the numbers to chart while the run plays (balancing: score, coins, health, enemies left, a win).
   * Return an
   * object of up to 12 finite numbers, read from obs (never from the page directly). The runtime samples it once a
   * second into the report's series and the live file; leave it out and only the run's own counts are charted.
   */
  metrics(obs) { return null; }
  /** After the episode, whatever happened. */
  async teardown(game) {}
}
