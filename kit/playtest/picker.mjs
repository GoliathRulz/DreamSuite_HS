// Flow: Rank available actions using prior outcomes and exploration weights.
// Works with: the playtest runtime and observation history.
// harness/playtest/picker.mjs - THE MOVE PICKER: chooses which move to make next, on this machine, with no model.
//
// Autopilot asks a paid decision model (TypeSafe's Jev) several times a second. The play tester asks this instead:
// plain arithmetic over what earlier runs of the same game learned, so a run costs no tokens at all.
//
// HOW A MOVE IS SCORED, in one situation (the harness's label for the screen, contract.mjs situation()):
//   worked     how often it worked here: (worked + 1) / (tried + 2), so a new move starts at one half
//   curiosity  a bonus that shrinks as it is tried, larger while the situation is young (the UCB1 rule), so every
//              move gets tried and the run does not settle on the first one that worked
//   hint       the harness's own priority for it (facts.priority, -5 to 5), a tenth a point
//   failing    minus 0.3 for each of its last tries here that did not work, up to three: it stops repeating a move
//              that keeps failing (Autopilot's "recent" rule)
//   urgent     taken at once (an error dialog's OK)
// With probability `explore` a move is drawn at random instead (seeded, so a run can be repeated exactly). A running
// move is kept unless another beats it by the harness's switch margin.
//
// WHAT IT LEARNS, after each move: worked, did not work, or could not tell (null: counted as tried only). The counts
// go to memory.mjs, one book per game, so the next run starts where this one stopped. Counts are capped (CAP) so a
// game that changes is relearned within a few runs instead of being outvoted by its past.

const CAP = 50;          // tries kept per move and situation: past it, both counts are scaled down together
// Weight assigned to trying less familiar actions.
const CURIOSITY = 0.6;
// Score reduction for unsuccessful moves.
const FAIL_PENALTY = 0.3;
// Failure streak used to discourage repeated attempts.
const FAIL_RUN = 3;

/** A small seeded random number source (mulberry32 over a string's hash): the same seed gives the same draws. */
export function seeded(seed) {
  let h = 2166136261 >>> 0;
  for (const ch of String(seed)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  let a = h || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The picker over a game's learned counts. stats is the book memory.mjs keeps ({ situation: { move: { tried, worked,
 * failed } } }); it is changed in place by learn(). seed makes the random draws repeatable; explore is the chance of a
 * random pick (0 to 0.5).
 */
export function createPicker({ stats = {}, seed = 'playtest', explore = 0.1 } = {}) {
  const rand = seeded(seed);
  const chance = clamp(Number(explore) || 0, 0, 0.5);
  const book = stats;

  const row = (situation, name) => (book[situation] && book[situation][name]) || { tried: 0, worked: 0, failed: 0 };

  // Count the current sequence of unsuccessful actions.
  function failingRun(situation, name, recent) {
    let n = 0;
    for (let i = recent.length - 1; i >= 0 && n < FAIL_RUN; i--) {
      const r = recent[i];
      if (r.situation !== situation || r.name !== name) continue;
      if (r.ok === false) n++; else break;
    }
    return n;
  }

  // Rank a possible action against previous outcomes.
  function score(situation, option, recent = []) {
    if (option.urgent) return Infinity;
    const s = row(situation, option.name);
    const all = Object.values(book[situation] || {}).reduce((t, r) => t + (r.tried || 0), 0);
    const worked = (s.worked + 1) / (s.worked + s.failed + 2);
    const curiosity = CURIOSITY * Math.sqrt(Math.log(all + 2) / (s.tried + 1));
    const hint = clamp(Number(option.facts && option.facts.priority) || 0, -5, 5) / 10;
    return worked + curiosity + hint - FAIL_PENALTY * failingRun(situation, option.name, recent);
  }

  /**
   * The pick among `offered` (Options). running: the move now running (an Option) or null. Returns { pick, scores,
   * why }: pick is the Option to run (the running one when it is kept), why is "only", "urgent", "random", "best",
   * "kept" or "switch".
   */
  function choose({ situation, offered, running = null, recent = [], margin = 0.25 }) {
    if (!offered.length) return { pick: running, scores: {}, why: 'none' };
    const scores = {};
    for (const o of offered) scores[o.name] = score(situation, o, recent);
    const urgent = offered.find((o) => o.urgent && (!running || running.name !== o.name));
    if (urgent) return { pick: urgent, scores, why: 'urgent' };
    if (offered.length === 1 && !running) return { pick: offered[0], scores, why: 'only' };
    let best = null;
    for (const o of offered) {
      // a tiny seeded nudge breaks ties, so two equal moves are not always taken in the order they were offered
      const v = scores[o.name] + rand() * 1e-6;
      if (!best || v > best.v) best = { o, v };
    }
    if (running) {
      const still = offered.find((o) => o.name === running.name);
      if (!running.interruptible) return { pick: running, scores, why: 'kept' };
      if (still && best.o.name !== running.name && best.v < scores[running.name] + margin) return { pick: running, scores, why: 'kept' };
      if (best.o.name === running.name) return { pick: running, scores, why: 'kept' };
      return { pick: best.o, scores, why: 'switch' };
    }
    if (chance > 0 && rand() < chance) return { pick: offered[Math.floor(rand() * offered.length)], scores, why: 'random' };
    return { pick: best.o, scores, why: 'best' };
  }

  /** What one move did: ok true (it worked), false (it did not) or null (cannot tell). */
  function learn(situation, name, ok) {
    if (!book[situation]) book[situation] = {};
    const s = book[situation][name] || (book[situation][name] = { tried: 0, worked: 0, failed: 0 });
    s.tried++;
    if (ok === true) s.worked++;
    else if (ok === false) s.failed++;
    if (s.worked + s.failed > CAP) {
      const k = CAP / (s.worked + s.failed);
      s.worked = Math.round(s.worked * k);
      s.failed = Math.round(s.failed * k);
      s.tried = Math.max(s.tried, s.worked + s.failed);
    }
    return s;
  }

  return { choose, learn, score, stats: book };
}
