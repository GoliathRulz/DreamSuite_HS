// Read the Mission run book and bounded local journal once for each requested view.
// Flow: validate with the bundled kit, fold repeated reports, keep final results ahead of old running rows.
// Works with: engine.rs and the Home, Runs, Gate health and Data readers.
function missionRuns(fs, path, target, clean, bookRows) {
  const records = new Map();
  let dropped = 0;
  let serial = 0;
  // Keep terminal results even if a delayed running report arrives after completion.
  function record(raw, local) {
    const c = clean(raw);
    if (!c.ok) {
      dropped++;
      return;
    }
    const run = c.run;
    const key = run.github
      ? JSON.stringify([run.github.repo, run.github.run, run.github.attempt, run.kind])
      : run.ref || 'row-' + ++serial;
    const previous = records.get(key);
    if (previous && (run.result === 'running' || (local && !previous.local && previous.run.result !== 'running')))
      return;
    run.id =
      previous?.run.id ||
      (local ? 'local-' : '') + (typeof raw.id === 'string' ? raw.id.slice(0, 40) : run.ref || run.started);
    records.set(key, { run, local: previous?.local ?? local });
  }
  for (const row of bookRows) record(row, false);
  try {
    const file = path.join(target, '.harness', 'runs.jsonl');
    const st = fs.lstatSync(file);
    const max = 8 * 1024 * 1024;
    if (st.isFile() && !fs.lstatSync(path.dirname(file)).isSymbolicLink()) {
      const fd = fs.openSync(file, 'r');
      try {
        const buf = Buffer.alloc(Math.min(max, st.size));
        const offset = st.size - buf.length;
        const bytes = fs.readSync(fd, buf, 0, buf.length, offset);
        const lines = buf.toString('utf8', 0, bytes).split('\n');
        if (offset) lines.shift();
        for (const line of lines.filter(Boolean).slice(-2000)) {
          try {
            record(JSON.parse(line), true);
          } catch {
            dropped++;
          }
        }
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch (e) {
    if (e.code !== 'ENOENT') dropped++;
  }
  const all = [...records.values()];
  return { runs: all.map((r) => r.run), local: all.filter((r) => r.local).length, dropped };
}

globalThis.missionRuns = missionRuns;
