// harness/amazing3d/selfrun.mjs - GENERATED: the self-run loop: up to five measured attempts at one stage, then a hand-off.
// Never edit by hand: a new kit release brings a new copy (harness/amazing3d/SELF-RUN.md).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../vr/chrome.mjs';
import { readNativeGlb, writeNativeGlb } from './project.mjs';
import { fitOutline } from './selfrun-fit.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const MAX_ATTEMPTS = 5;
export const SEED_BOOK = path.join(root, '../.harness/amazing3d-selfrun/learned-seed.jsonl');

export const STAGES = {
  fit: {
    bar: 0.94,
    pass(raw) {
      const fails = [];
      for (const [view, m] of Object.entries(raw.views)) if (!(m.iou >= this.bar)) fails.push(view + ' outline ' + m.iou.toFixed(3) + ' < ' + this.bar);
      return fails;
    },
    async prepare(ctx) {
      const art = Object.fromEntries(Object.entries(ctx.options.art || {}).filter(([, f]) => f));
      if (!Object.keys(art).length) throw new Error('give at least one view of the art (--front, --side, --back)');
      for (const f of Object.values(art)) if (!fs.existsSync(f)) throw new Error('not found: ' + f);
      return { art, sources: Object.keys(art).sort().map((v) => v + ':' + art[v]), start: { main: ctx.options.model } };
    },
    strategies: [
      { gain: 0.7, smooth: 2 }, { gain: 0.9, smooth: 1 }, { gain: 1, smooth: 0 }, { gain: 1, smooth: 3 },
      { gain: 0.5, smooth: 5 }, { gain: 0.8, smooth: 4 }, { gain: 1, smooth: 2 }, { gain: 0.6, smooth: 0 },
    ],
    async build(best, settings) {
      const built = fitOutline(readNativeGlb(fs.readFileSync(best.files.main)), best.raw, settings);
      return { main: writeNativeGlb(built.json, built.bin) };
    },
    async measure(files, ctx, prepared) {
      const raw = await measureWith(ctx.browser, ctx.server, files.main, prepared.art);
      const scores = {}, fails = this.pass(raw), pictures = {};
      for (const [view, m] of Object.entries(raw.views)) {
        scores[view] = m.iou;
        pictures[view] = m.overlay;
        delete m.overlay; // the picture goes to disk; what is kept in memory and the ledger is numbers only
      }
      return { scores, fails, score: mean(Object.values(scores)), pictures, raw };
    },
  },

  tiers: {
    outlineBar: 0.98,
    faceBar: 0.005,
    budgets: { character: { pc: 60000, phone: 20000 }, creature: { pc: 60000, phone: 20000 }, vehicle: { pc: 80000, phone: 30000 }, machine: { pc: 80000, phone: 30000 } },
    async prepare(ctx) {
      const kind = String(ctx.options.kind || 'character');
      const budget = this.budgets[kind];
      if (!budget) throw new Error('no such kind: ' + kind + ' (kinds: ' + Object.keys(this.budgets).join(', ') + ')');
      const outlines = {};
      for (const view of ['front', 'side', 'back']) {
        outlines[view] = path.join(ctx.dir, 'original-' + view + '.png');
        fs.writeFileSync(outlines[view], await outlineOf(ctx.browser, ctx.server, ctx.options.model, view));
      }
      return { kind, budget, outlines, sources: ['kind:' + kind], start: null };
    },
    strategies: [
      {}, { covered: true }, { joinShare: 0.45 }, { covered: true, joinShare: 0.45 }, { joinShare: 0.6 }, { small: 16 },
      { joinShare: 0.45, small: 16 }, { covered: true, joinShare: 0.6, small: 16 },
    ],
    help(best) {
      return best.fails.some((f) => /budget/.test(f)) && best.fails.some((f) => /^phone|^pc/.test(f))
        ? ['the face alone may be over the budget: kit lod.mjs --thin-face or --face-box, only with the owner\'s OK (kit lod README)']
        : [];
    },
    async build(best, settings, ctx, prepared) {
      const out = {};
      for (const tier of ['pc', 'phone']) out[tier] = await ctx.lod(ctx.options.model, prepared.budget[tier], settings);
      return out;
    },
    async measure(files, ctx, prepared) {
      const scores = {}, fails = [], pictures = {};
      const looked = new Map(); // two tiers with the very same bytes are looked at once
      for (const tier of ['pc', 'phone']) {
        const triangles = countTriangles(readNativeGlb(fs.readFileSync(files[tier])));
        scores[tier + ' triangles'] = triangles;
        if (triangles > prepared.budget[tier]) fails.push(tier + ' has ' + triangles + ' triangles, over the ' + prepared.kind + ' budget of ' + prepared.budget[tier]);
        const bytes = sha(fs.readFileSync(files[tier]));
        if (!looked.has(bytes)) looked.set(bytes, { raw: await measureWith(ctx.browser, ctx.server, files[tier], prepared.outlines), face: await faceWith(ctx.browser, ctx.server, ctx.options.model, files[tier]) });
        const { raw, face } = looked.get(bytes);
        for (const [view, m] of Object.entries(raw.views)) {
          scores[tier + ' ' + view] = m.iou;
          if (!(m.iou >= this.outlineBar)) fails.push(tier + ' ' + view + ' outline ' + m.iou.toFixed(3) + ' < ' + this.outlineBar + ' of the Original');
          pictures[tier + '-' + view] = m.overlay;
        }
        for (const [angle, changed] of Object.entries(face.changed)) {
          scores[tier + ' face ' + angle] = changed;
          if (!(changed <= this.faceBar)) fails.push(tier + ' face ' + angle + ' changed ' + (changed * 100).toFixed(2) + '% > 0.5%');
        }
      }
      const outlineScores = Object.entries(scores).filter(([k]) => /(front|side|back)$/.test(k)).map(([, v]) => v);
      const over = fails.some((f) => /budget/.test(f));
      return { scores, fails, score: mean(outlineScores) * (over ? 0.5 : 1), pictures, raw: null };
    },
  },

  build: {
    bar: 0.96,
    async prepare(ctx) {
      const file = ctx.options.recipe || ctx.options.model;
      const recipe = readRecipe(file);
      const dir = path.dirname(path.resolve(file));
      const views = Object.values(recipe.views).map((v) => path.join(dir, v));
      for (const f of views) if (!fs.existsSync(f)) throw new Error('the recipe names a view that is not there: ' + f);
      const tools = new Set(recipe.steps.map(stepName));
      if (!recipe.steps.some(isLayover)) throw new Error('the recipe has no layover step: a build the loop cannot score is not a try');
      const has = (tool, flag, value) => recipe.steps.some((step) => stepName(step) === tool && (step.args || []).some((a, i, all) => a === flag && (value === true || all[i + 1] === String(value))));
      const fits = (settings) => Object.fromEntries(Object.entries(settings).filter(([tool]) => tools.has(tool))
        .map(([tool, flags]) => [tool, Object.fromEntries(Object.entries(flags).filter(([flag, value]) => !has(tool, flag, value)))])
        .filter(([, flags]) => Object.keys(flags).length));
      const inputs = [];
      if (recipe.start?.carve) inputs.push(path.join(dir, recipe.start.carve, 'carve.obj'));
      for (const step of recipe.steps) {
        if (step.spec) inputs.push(path.join(dir, step.spec));
        if (step.script) inputs.push(path.join(dir, step.script));
        for (const arg of step.args || []) if (/^\{recipe\}\//.test(arg)) inputs.push(path.join(dir, arg.slice(9)));
      }
      return { recipe: file, family: recipe.family, tools, fits, built: new Set(), sources: ['recipe:' + file, ...views.map((v) => 'art:' + v), ...inputs.filter((f) => fs.existsSync(f)).map((f) => 'input:' + f)], start: null, cache: new Map() };
    },
    strategies: [
      {},
      { paint: { '--auto-patch': true } },
      { outlinefit: { '--rounds': '7' } },
      { paint: { '--auto-patch': true, '--auto-over': 'hand,head' } },
      { paint: { '--mirror-blur': '25' } },
      { roundsides: { '--order': '4', '--face': '42' } },
      { outlinefit: { '--rounds': '7', '--most': '0.035' } },
      { paint: { '--auto-patch': true, '--auto-grow': '5' } },
    ],
    help(best) {
      const out = [];
      if (best.fails.some((f) => /ghost/.test(f))) out.push('a second face from three-quarters: kit rig/paint.py --front-to-side band (L1045) or --front-only on the head');
      if (best.fails.some((f) => /stray/.test(f))) out.push('part paint left on the body: a --patch zone for what --auto-patch missed (L1048), then teach the finder');
      if (best.fails.some((f) => /layover/.test(f))) out.push('outline off the art: headfit heights, outlinefit --keep, or the carve\'s views (L1043)');
      return out;
    },
    async build(best, settings, ctx, prepared) {
      const tries = prepared.fits(settings);
      const key = settingsKey(Object.fromEntries(Object.entries(tries).map(([tool, flags]) => [tool, settingsKey(flags)])));
      if (prepared.built.has(key)) throw Object.assign(new Error('the same recipe settings as an earlier try'), { retry: true });
      prepared.built.add(key);
      const run = await ctx.recipe(prepared.recipe, tries);
      if (run.verdict === 'failed') {
        const step = run.steps.find((s) => s.exit !== 0 && s.exit !== undefined) || {};
        throw Object.assign(new Error('the recipe stopped at ' + (step.tool || 'a step') + ': ' + String(step.tail || '').slice(-300)), { retry: true });
      }
      if (!run.glb || !fs.existsSync(run.glb) || !run.layoverReport) throw Object.assign(new Error('the recipe made no game file or no layover report'), { retry: true });
      const bytes = fs.readFileSync(run.glb);
      prepared.cache.set(sha(bytes), { report: run.layoverReport, run: run.summary, settings: tries });
      return { main: bytes };
    },
    async measure(files, ctx, prepared) {
      const hit = prepared.cache.get(sha(fs.readFileSync(files.main)));
      if (!hit) throw new Error('no layover report for this build');
      const { report } = hit;
      const scores = {};
      for (const [view, r] of Object.entries(report.views || {})) scores[view + ' layover'] = r.layover;
      for (const [view, r] of Object.entries(report.quarters || {})) { scores[view + ' ghost'] = r.ghost; scores[view + ' stray'] = r.stray; }
      const fails = [...(report.fails || [])];
      for (const view of ['front', 'side', 'back']) if (!report.views?.[view]) fails.push(view + ' not scored: the recipe gives no ' + view + ' view');
      const faults = Object.values(report.quarters || {}).reduce((sum, r) => sum + (r.ghost || 0) + (r.stray || 0), 0);
      return { scores, fails, score: (report.mean || 0) - faults, pictures: {}, raw: null };
    },
  },
};

export function countTriangles(glb) {
  let total = 0;
  for (const node of glb.json.nodes) {
    if (node.mesh === undefined) continue;
    for (const prim of glb.json.meshes[node.mesh].primitives) {
      if ((prim.mode ?? 4) !== 4) continue;
      const count = prim.indices !== undefined ? glb.json.accessors[prim.indices].count : glb.json.accessors[prim.attributes.POSITION].count;
      total += Math.floor(count / 3);
    }
  }
  return total;
}

export function kitLod(kit) {
  const script = path.join(kit || '', 'tools/lod/lod.mjs');
  return async (original, triangles, settings) => {
    if (!kit || !fs.existsSync(script)) throw new Error('the kit\'s lod.mjs is not at ' + script + ': set AMAZING3D_KIT to the Character Rig Kit checkout');
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'amazing3d-lod-')), 'cut.glb');
    const args = [script, original, out, '--tris', String(triangles)];
    if (settings.covered) args.push('--covered');
    if (settings.joinShare) args.push('--join-share', String(settings.joinShare));
    if (settings.small) args.push('--small', String(settings.small));
    try {
      await new Promise((resolve, reject) => execFile(process.execPath, args, { timeout: 600000, maxBuffer: 8 << 20 }, (error, stdout, stderr) => (error ? reject(new Error('lod.mjs failed: ' + (stderr || error.message).slice(-400))) : resolve(stdout))));
      return fs.readFileSync(out);
    } finally { fs.rmSync(path.dirname(out), { recursive: true, force: true }); }
  };
}

export const stepName = (step) => (step.tool === 'kit' ? step.name || path.basename(String(step.script || ''), '.py') : step.tool);
const isLayover = (step) => step.tool === 'layover' || (step.tool === 'kit' && /(^|\/)layover\.py$/.test(String(step.script || '')));

export const sameChain = (chain) => chain.split(' > ').filter((step, i, all) => step !== all[i - 1]).join(' > ');

export function recipeChain(recipe) {
  return sameChain(recipe.steps.map((step) => (step.tool === 'kit' ? 'kit:' + step.script : step.tool)).join(' > '));
}

export function withSettings(recipe, settings = {}) {
  const out = JSON.parse(JSON.stringify(recipe));
  for (const step of out.steps) {
    const flags = settings[stepName(step)];
    if (!flags) continue;
    const args = [...(step.args || [])];
    for (const [flag, value] of Object.entries(flags)) {
      for (let i = args.length - 1; i >= 0; i--) if (args[i] === flag) args.splice(i, i + 1 < args.length && !/^--\D/.test(args[i + 1]) ? 2 : 1);
      if (value === null) continue;
      args.push(...(value === true ? [flag] : [flag, typeof value === 'string' ? value : JSON.stringify(value)]));
    }
    step.args = args;
  }
  return out;
}

export function recipeNeeds(recipe) {
  const needs = new Set();
  for (const step of recipe.steps) {
    if (step.spec) needs.add(step.spec);
    if (step.script && step.tool === 'run') needs.add(step.script);
    for (const arg of step.args || []) for (const m of String(arg).matchAll(/\{recipe\}\/([^\s'"]+)/g)) needs.add(m[1]);
  }
  return [...needs].sort();
}

const place = /(^|[^a-z.])n?[xyz]\s*[)<>*/+-]|=\s*-?[\d.]+,-?[\d.]+|^\d+,\d+,\d+,\d+(;|$)/i;
const ownFlags = new Set(['--height', '--head-z', '--axis', '--color', '--into', '--shift']);

export const recipeMeasured = (steps) => {
  const out = new Set();
  for (const step of steps) {
    const args = (step.args || []).map(String);
    args.forEach((value, i) => {
      const flag = i && args[i - 1].startsWith('--') ? args[i - 1] : '';
      if (!value.startsWith('--') && ((flag && ownFlags.has(flag)) || place.test(value))) out.add((stepName(step) + ' ' + flag).trim());
    });
  }
  return [...out];
};

export function recipeEntry(recipe, { family, piece, source, scores = null, passed = false, approved = null, shape = null, fit = null }) {
  const { views, start, ...rest } = recipe;
  return {
    kind: 'recipe', stage: 'build', family: family || recipe.family || 'any', piece: piece || recipe.piece, passed, ...(approved ? { approved } : {}), scores, source,
    chain: recipeChain(recipe), needs: recipeNeeds(recipe), start: Object.keys(start || {}), recipe: rest, ...(shape ? { shape } : {}), ...(fit ? { fit } : {}),
  };
}

const surety = (r) => (r.passed ? 2 : r.approved ? 1 : 0);

export function recipesFor(book, family) {
  const recipes = book.filter((r) => r.kind === 'recipe');
  const own = recipes.filter((r) => r.family === family);
  const plan = String(family).split('-').pop();
  const chains = new Map();
  for (const r of own.length ? own : recipes.filter((x) => String(x.family).split('-').pop() === plan)) {
    const chain = sameChain(r.chain);
    if (!chains.has(chain)) chains.set(chain, { chain, passedBy: new Set(), backedBy: new Set(), latest: null, best: -Infinity });
    const c = chains.get(chain);
    if (r.passed) c.passedBy.add(r.piece);
    if (surety(r)) c.backedBy.add(r.piece);
    const score = r.scores?.mean ?? (r.passed ? 1 : 0);
    if (!c.latest || surety(r) > surety(c.latest) || (surety(r) === surety(c.latest) && score >= c.best)) { c.latest = r; c.best = score; }
  }
  const promoted = (c) => Number(c.passedBy.size >= 2);
  const word = (c) => (promoted(c) ? 'promoted' : c.passedBy.size ? 'passed once' : c.backedBy.size ? 'approved, ' + c.backedBy.size + (c.backedBy.size === 1 ? ' model' : ' models') : 'by hand, not passed');
  return [...chains.values()].sort((a, b) => promoted(b) - promoted(a) || b.backedBy.size - a.backedBy.size || b.passedBy.size - a.passedBy.size || b.best - a.best)
    .map((c) => ({ ...c.latest, chain: c.chain, learned: word(c), ...(own.length ? {} : { borrowed: c.latest.family }) }));
}

export function draftRecipe(book, family, { piece, views, start = {}, turns, height }) {
  const best = recipesFor(book, family)[0];
  if (!best) throw new Error('the recipe book has no recipe for the family ' + family + ': build one by hand and teach it (--learn)');
  const swap = (x) => (typeof x === 'string' ? x.split(best.piece).join(piece) : x);
  const steps = best.recipe.steps.map((step) => ({ ...JSON.parse(JSON.stringify(step)), ...(step.args ? { args: step.args.map(swap) } : {}) }));
  const measured = [...(height ? [] : ['height']), ...recipeMeasured(steps)];
  const recipe = { ...JSON.parse(JSON.stringify(best.recipe)), steps, piece, family, views, start, notes: 'Drafted by amazing3d-selfrun --draft from ' + best.piece + ' (' + best.learned + ', chain ' + best.chain + '). Give this model its own files under needs before the build stage runs it.' + (measured.length ? ' These flags still hold ' + best.piece + '\'s own measurements, so measure them again or take them out: ' + measured.join(', ') + '.' : '') };
  if (turns) recipe.turns = turns; else delete recipe.turns;
  delete recipe.turns_why;
  if (height) recipe.height = height;
  const missingStart = best.start.filter((k) => !start[k]);
  const shape = best.shape ? { piece, family, views, start: start.mesh ? { mesh: start.mesh } : {}, notes: 'Drafted with ' + piece + '\'s recipe from ' + best.piece + ': makes its start from a shape model. Measure again: ' + (recipeMeasured(best.shape).join(', ') || 'nothing') + '.', ...(turns ? { turns } : {}), steps: JSON.parse(JSON.stringify(best.shape)) } : null;
  return { recipe, from: { piece: best.piece, learned: best.learned, chain: best.chain, ...(best.borrowed ? { borrowed: best.borrowed } : {}) }, needs: recipeNeeds(recipe), measured, missingStart, shape, fit: best.fit || [] };
}

export function readRecipe(file) {
  if (!file || !fs.existsSync(file)) throw new Error('give the build recipe (--recipe recipe.json): not found: ' + file);
  const recipe = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!recipe.piece || !recipe.views || !Array.isArray(recipe.steps)) throw new Error('a recipe needs piece, views and steps (kit tools/recipe.py)');
  return recipe;
}

export function kitRecipe(kit, python, dir) {
  const script = path.join(kit || '', 'tools/recipe.py');
  return async (recipe, settings) => {
    if (!kit || !fs.existsSync(script)) throw new Error('the kit\'s recipe.py is not at ' + script + ': set AMAZING3D_KIT to the Character Rig Kit checkout');
    const key = sha(Buffer.from(settingsKey(settings) + '|' + JSON.stringify(settings))).slice(0, 12);
    const work = path.join(dir, 'build-' + key);
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { recursive: true });
    const settingsFile = path.join(work, 'settings.json');
    fs.writeFileSync(settingsFile, JSON.stringify(settings));
    await new Promise((resolve) => execFile(python || process.env.AMAZING3D_PYTHON || 'python3', [script, recipe, '--work', work, '--settings', settingsFile], { timeout: 2400000, maxBuffer: 16 << 20, cwd: path.dirname(path.resolve(recipe)) }, () => resolve()));
    const runFile = path.join(work, 'recipe-run.json');
    if (!fs.existsSync(runFile)) return { verdict: 'failed', steps: [{ tool: 'recipe.py', exit: 1, tail: 'no recipe-run.json (the runner did not start: check AMAZING3D_PYTHON has bpy)' }] };
    const run = JSON.parse(fs.readFileSync(runFile, 'utf8'));
    const lay = run.steps.find((step) => step.tool === 'layover' && step.layover) || run.steps.find((step) => step.tool === 'kit' && step.reports?.layover && /layover/.test(step.cmd || ''));
    if (lay && !lay.layover) lay.layover = lay.reports.layover;
    let glb = null;
    if (run.glb && fs.existsSync(run.glb)) { glb = path.join(work, path.basename(run.glb)); fs.copyFileSync(run.glb, glb); }
    for (const entry of fs.readdirSync(work, { withFileTypes: true })) {
      if (!entry.isDirectory() && !entry.name.endsWith('.blend') && !entry.name.endsWith('-joints.json')) continue;
      if (entry.isDirectory() && (entry.name === 'logs' || /-layover$/.test(entry.name))) continue;
      fs.rmSync(path.join(work, entry.name), { recursive: true, force: true });
    }
    return { verdict: run.verdict, glb, layoverReport: lay ? lay.layover : null, steps: run.steps, summary: { seconds: run.steps.reduce((t, step) => t + (step.seconds || 0), 0), work } };
  };
}

const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const mean = (values) => (values.length ? values.reduce((sum, x) => sum + x, 0) / values.length : 0);
const settingsKey = (s) => JSON.stringify(Object.keys(s).sort().reduce((o, k) => (o[k] = s[k], o), {}));

function readLines(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}
const append = (file, record) => fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...record }) + '\n');

export function learnedOrder(book, stage, family) {
  const pieces = new Map();
  for (const r of book) if (r.kind !== 'recipe' && r.stage === stage && r.family === family) {
    const key = settingsKey(r.settings);
    if (!pieces.has(key)) pieces.set(key, { settings: r.settings, pieces: new Set() });
    pieces.get(key).pieces.add(r.piece);
  }
  const all = [...pieces.values()];
  const promoted = all.filter((e) => e.pieces.size >= 2).sort((a, b) => b.pieces.size - a.pieces.size).map((e) => ({ ...e.settings, learned: 'promoted' }));
  const quarantined = all.filter((e) => e.pieces.size < 2).map((e) => ({ ...e.settings, learned: 'quarantined' }));
  return [...promoted, ...quarantined];
}

export async function startServer() {
  const files = new Map([
    ['/measure.html', path.join(root, 'amazing3d/selfrun/measure.html')],
    ['/measure.js', path.join(root, 'amazing3d/selfrun/measure.js')],
    ['/engine/amazing3d.min.js', path.join(root, 'amazing3d/engine/amazing3d.min.js')],
  ]);
  const server = http.createServer((req, res) => {
    const file = files.get(new URL(req.url, 'http://localhost').pathname);
    if (!file) { res.writeHead(404).end(); return; }
    const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : file.endsWith('.jpg') ? 'image/jpeg' : 'model/gltf-binary';
    fs.readFile(file, (error, bytes) => { if (error) res.writeHead(404).end(); else res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(bytes); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let count = 0;
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    share(file) { const name = '/file/' + (++count) + path.extname(file).toLowerCase(); files.set(name, file); return name; },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const measurePage = {
  open: new WeakMap(),
  async ask(browser, server, work, args) {
    let page = this.open.get(browser);
    try {
      if (!page) {
        page = await browser.newPage({ width: 800, height: 800 });
        this.open.set(browser, page);
        await page.goto(server.url + '/measure.html');
        await page.eval(`new Promise((ready, never) => {
          const end = Date.now() + 20000;
          const look = () => (window.selfrunReady === true ? ready(true) : Date.now() > end ? never(new Error('the measure page never became ready')) : setTimeout(look, 25));
          look();
        })`);
      }
      const result = await page.eval('window.' + work + '(' + JSON.stringify(args) + ')', 120000);
      if (page.errors.length) throw new Error('the measure page failed: ' + page.errors.join('; '));
      return result;
    } catch (error) {
      this.open.delete(browser);
      if (page) await page.close().catch(() => {});
      throw error;
    }
  },
};

export async function measureWith(browser, server, modelFile, art) {
  return measurePage.ask(browser, server, 'selfrunMeasure', { model: server.share(modelFile), art: Object.fromEntries(Object.entries(art).map(([v, f]) => [v, server.share(f)])) });
}

export async function outlineOf(browser, server, modelFile, view, size = 512) {
  const url = await measurePage.ask(browser, server, 'selfrunOutline', { model: server.share(modelFile), view, size });
  return Buffer.from(url.split(',')[1], 'base64');
}

export async function faceWith(browser, server, originalFile, versionFile) {
  return measurePage.ask(browser, server, 'selfrunFace', { original: server.share(originalFile), version: server.share(versionFile) });
}

function savePictures(dir, label, pictures) {
  for (const [name, url] of Object.entries(pictures || {})) fs.writeFileSync(path.join(dir, label + '-' + name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
}

function toWip(wip, piece, stage, files, label) {
  const dir = path.join(wip, piece, 'wip');
  fs.mkdirSync(dir, { recursive: true });
  const viewerFile = path.join(dir, 'viewer.json');
  const viewer = fs.existsSync(viewerFile) ? JSON.parse(fs.readFileSync(viewerFile, 'utf8')) : { name: piece, sub: 'Work in progress', notes: '', poses: [] };
  viewer.poses = (viewer.poses || []).filter((p) => !String(p.id).startsWith('selfrun-' + stage));
  const shown = [];
  for (const [role, file] of Object.entries(files)) {
    const name = piece + '.selfrun-' + stage + (role === 'main' ? '' : '.' + role) + '.glb';
    fs.copyFileSync(file, path.join(dir, name));
    viewer.poses.push({ id: 'selfrun-' + stage + (role === 'main' ? '' : '-' + role), label: label + (role === 'main' ? '' : ' (' + role + ')'), file: name });
    shown.push(path.join(dir, name));
  }
  fs.writeFileSync(viewerFile, JSON.stringify(viewer, null, 2) + '\n');
  return shown;
}

export async function selfRun(options) {
  const { piece } = options;
  const stageName = options.stage || 'fit';
  const stage = STAGES[stageName];
  if (!stage) throw new Error('no such stage: ' + stageName + ' (stages: ' + Object.keys(STAGES).join(', ') + ')');
  if (!/^[a-z0-9][a-z0-9._-]{0,80}$/i.test(String(piece || ''))) throw new Error('give --piece as a plain id (letters, digits, . _ -)');
  if (stageName === 'build' && !options.model && options.recipe) options = { ...options, model: options.recipe };
  if (!options.model || !fs.existsSync(options.model)) throw new Error('not found: ' + options.model);
  const model = options.model;
  const max = Math.min(MAX_ATTEMPTS, Math.max(1, Number(options.max) || MAX_ATTEMPTS));
  const family = String(options.family || 'any');
  const work = path.resolve(options.work || process.env.AMAZING3D_WORK || path.join(root, '../.harness/amazing3d-selfrun'));
  const dir = path.join(work, piece, stageName);
  fs.mkdirSync(dir, { recursive: true });
  const ledgerFile = path.join(dir, 'ledger.jsonl');
  const bookFile = path.join(work, 'learned.jsonl');
  const earlier = readLines(ledgerFile);

  let started = null;
  const browser = {
    newPage: async (viewport) => (await (started ||= launch())).newPage(viewport),
    close: async () => { if (started) await started.then((chrome) => chrome.close(), () => {}); },
  };
  const server = await startServer();
  try {
    const ctx = { browser, server, options, dir, lod: options.lod || kitLod(options.kit || process.env.AMAZING3D_KIT), recipe: options.recipeRunner || kitRecipe(options.kit || process.env.AMAZING3D_KIT, options.python, dir) };
    const prepared = await stage.prepare(ctx);
    const sourceKey = sha(Buffer.concat([fs.readFileSync(model), ...prepared.sources.map((s) => {
      const [label, file] = [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)];
      return Buffer.concat([Buffer.from(label), fs.existsSync(file) && !['kind'].includes(label) ? fs.readFileSync(file) : Buffer.from(file)]);
    })]));
    const lastSourceAt = earlier.findLastIndex((r) => r.event === 'source');
    const sameSource = lastSourceAt >= 0 && earlier[lastSourceAt].source === sourceKey;
    const segment = sameSource ? earlier.slice(lastSourceAt) : [];
    const done = segment.find((r) => r.event === 'pass' || r.event === 'escalate');
    if (done) return { verdict: done.event, attempts: done.attempts, best: done.best, ledger: ledgerFile, note: 'already decided for this source; change the model or what it is measured against to run again' };
    if (!sameSource) append(ledgerFile, { event: 'source', source: sourceKey, piece, stage: stageName, family, model: path.basename(model), against: prepared.sources.map((s) => path.basename(s)), restarted: lastSourceAt >= 0 });
    const seen = new Set(segment.filter((r) => r.event === 'attempt' && r.candidate).map((r) => r.candidate));
    let counted = segment.filter((r) => r.event === 'attempt' && r.counted).length;

    let best = { files: null, score: -Infinity, attempt: 0, fails: ['no attempt yet'] };
    if (prepared.start) {
      const m = await stage.measure.call(stage, prepared.start, ctx, prepared);
      savePictures(dir, 'start', m.pictures);
      append(ledgerFile, { event: 'start', scores: m.scores, fails: m.fails });
      best = { files: prepared.start, raw: m.raw, score: m.score, attempt: 0, fails: m.fails };
      seen.add(sha(Buffer.concat(Object.values(prepared.start).map((f) => fs.readFileSync(f)))));
      if (!m.fails.length) {
        append(ledgerFile, { event: 'pass', best: { attempt: 0, score: m.score }, attempts: counted });
        return { verdict: 'pass', attempts: counted, best, ledger: ledgerFile };
      }
    }
    const order = [...learnedOrder([...readLines(SEED_BOOK), ...readLines(bookFile)], stageName, family), ...stage.strategies];
    const tried = new Set();
    for (const settings of order) {
      if (counted >= max) break;
      const { learned, ...plain } = settings;
      const key = settingsKey(plain);
      if (tried.has(key)) continue;
      tried.add(key);
      const started = Date.now();
      let built;
      try {
        built = await stage.build.call(stage, best, plain, ctx, prepared);
      } catch (error) {
        if (error.retry) { append(ledgerFile, { event: 'attempt', settings: plain, learned: learned || null, counted: false, why: 'build failed: ' + error.message, ms: Date.now() - started }); continue; }
        append(ledgerFile, { event: 'refused', settings: plain, reason: error.message, counted: false });
        return escalate(dir, ledgerFile, { piece, stage: stageName, best, counted, reason: 'native ' + stageName + ' cannot apply: ' + error.message });
      }
      const candidate = sha(Buffer.concat(Object.values(built)));
      if (seen.has(candidate)) {
        append(ledgerFile, { event: 'attempt', settings: plain, learned: learned || null, candidate, counted: false, why: 'same output as an earlier attempt' });
        continue;
      }
      seen.add(candidate);
      const files = {};
      for (const [role, bytes] of Object.entries(built)) { files[role] = path.join(dir, 'attempt-' + (counted + 1) + (role === 'main' ? '' : '.' + role) + '.glb'); fs.writeFileSync(files[role], bytes); }
      let m;
      try { m = await stage.measure.call(stage, files, ctx, prepared); } catch (error) {
        append(ledgerFile, { event: 'attempt', settings: plain, candidate, counted: false, why: 'measure failed: ' + error.message });
        seen.delete(candidate); // never measured, so a later identical output is not a repeat of a measured one
        for (const f of Object.values(files)) fs.rmSync(f, { force: true });
        continue;
      }
      counted++;
      savePictures(dir, 'attempt-' + counted, m.pictures);
      append(ledgerFile, { event: 'attempt', attempt: counted, settings: plain, learned: learned || null, candidate, counted: true, ms: Date.now() - started, scores: m.scores, fails: m.fails });
      if (m.score > best.score) best = { files, raw: m.raw, score: m.score, attempt: counted, fails: m.fails };
      if (!m.fails.length) {
        best = { files, raw: m.raw, score: m.score, attempt: counted, fails: [] };
        append(ledgerFile, { event: 'pass', best: { attempt: counted, files: Object.values(files).map((f) => path.basename(f)), score: m.score }, attempts: counted });
        append(bookFile, { stage: stageName, family, piece, settings: plain, attempts: counted, source: sourceKey });
        if (stageName === 'build') append(bookFile, recipeEntry(withSettings(readRecipe(prepared.recipe), plain), { family, piece, source: 'loop', passed: true, scores: { mean: prepared.cache.get(candidate)?.report?.mean ?? null } }));
        const wip = options.wip || process.env.AMAZING3D_WIP;
        const shown = wip ? toWip(wip, piece, stageName, files, 'Self-run ' + stageName + ', attempt ' + counted) : null;
        return { verdict: 'pass', attempts: counted, best, ledger: ledgerFile, wip: shown };
      }
    }
    return escalate(dir, ledgerFile, { piece, stage: stageName, best, counted, reason: counted >= max ? max + ' measured attempts did not reach the bar' : 'no untried settings were left before ' + max + ' attempts' });
  } finally {
    await browser.close();
    await server.close();
  }
}

function escalate(dir, ledgerFile, { piece, stage, best, counted, reason }) {
  const escalation = {
    piece, stage, attempts: counted, reason,
    best: { attempt: best.attempt, files: best.files ? Object.values(best.files).map((f) => path.basename(f)) : [], score: best.score, fails: best.fails },
    next: [...(STAGES[stage].help ? STAGES[stage].help(best) : []), 'kit Blender recipe for this stage (rig kit scripts, no AI)', 'AI help, only with the owner\'s spending OK'],
  };
  fs.writeFileSync(path.join(dir, 'escalation.json'), JSON.stringify(escalation, null, 2) + '\n');
  append(ledgerFile, { event: 'escalate', best: escalation.best, attempts: counted, reason });
  return { verdict: 'escalate', attempts: counted, best, ledger: ledgerFile, escalation };
}

export function recipeBookCommand(args) {
  const work = path.resolve(args.work || process.env.AMAZING3D_WORK || path.join(root, '../.harness/amazing3d-selfrun'));
  const bookFile = path.join(work, 'learned.jsonl');
  if (args.learn) {
    const recipe = readRecipe(args.learn);
    const run = args.run && fs.existsSync(args.run) ? JSON.parse(fs.readFileSync(args.run, 'utf8')) : null;
    const passed = !!run && run.verdict === 'built';
    const entry = recipeEntry(withSettings(recipe, run?.settings || {}), { family: args.family, source: 'hand: ' + path.basename(path.dirname(path.resolve(args.learn))), passed, scores: run?.layover ? { mean: run.layover.mean } : null });
    fs.mkdirSync(work, { recursive: true });
    append(bookFile, entry);
    return { learned: entry.piece, family: entry.family, chain: entry.chain, passed, needs: entry.needs, book: bookFile };
  }
  if (!/^[a-z0-9][a-z0-9._-]{0,80}$/i.test(String(args.draft))) throw new Error('give --draft a plain piece id');
  if (!args.family) throw new Error('--draft needs --family');
  if (!args.out) throw new Error('--draft needs --out <new recipe.json>');
  const outDir = path.dirname(path.resolve(args.out));
  const views = { ...args.views };
  for (const v of ['front', 'side', 'back']) if (args.art[v]) views[v] = args.art[v];
  for (const v of ['front', 'side', 'back']) if (!views[v]) throw new Error('--draft needs --' + v);
  const rel = (f) => path.relative(outDir, path.resolve(f)).split(path.sep).join('/');
  const d = draftRecipe([...readLines(SEED_BOOK), ...readLines(bookFile)], args.family, { piece: args.draft, views: Object.fromEntries(Object.entries(views).map(([k, f]) => [k, rel(f)])), start: Object.fromEntries(Object.entries(args.start || {}).map(([k, f]) => [k, rel(f)])) });
  const shapeOut = d.shape ? args.out.replace(/\.json$/, '') + '-shape.json' : null;
  for (const file of [args.out, shapeOut]) if (file && fs.existsSync(file)) throw new Error('not overwriting ' + file);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(d.recipe, null, 1) + '\n');
  if (shapeOut) fs.writeFileSync(shapeOut, JSON.stringify(d.shape, null, 1) + '\n');
  return { drafted: args.out, ...(shapeOut ? { shape: shapeOut, fit: d.fit } : {}), from: d.from, measured: d.measured, needs: d.needs.filter((f) => !fs.existsSync(path.join(outDir, f))), missingStart: d.missingStart };
}

function parseArgs(argv) {
  const out = { art: {} };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], value = argv[i + 1];
    if (['--front', '--side', '--back'].includes(flag)) { out.art[flag.slice(2)] = value; i++; }
    else if (['--piece', '--stage', '--model', '--family', '--work', '--wip', '--max', '--kind', '--kit', '--recipe', '--python', '--learn', '--draft', '--out', '--run'].includes(flag)) { out[flag.slice(2)] = value; i++; }
    else if (flag === '--view') { const [k, v] = String(value).split('='); (out.views ||= {})[k] = v; i++; }
    else if (flag === '--start') { const [k, v] = String(value).split('='); (out.start ||= {})[k] = v; i++; }
    else throw new Error('unknown argument: ' + flag);
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.learn || args.draft) { console.log(JSON.stringify(recipeBookCommand(args), null, 2)); process.exit(0); }
    const result = await selfRun(args);
    console.log(JSON.stringify({ verdict: result.verdict, attempts: result.attempts, best: { attempt: result.best.attempt, score: result.best.score }, ledger: result.ledger, escalation: result.escalation?.reason || null, wip: result.wip || null, note: result.note || null }, null, 2));
    process.exit(result.verdict === 'pass' ? 0 : 2);
  } catch (error) {
    console.error('amazing3d-selfrun: ' + error.message);
    process.exit(1);
  }
}
