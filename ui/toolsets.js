// Optional development languages on this PC, with an explicit Admin consent switch.
// Flow: inspect on demand, choose packages, authenticate once and read the new version report.
// Works with: index.html and commands/toolsets.rs.
(function () {
  const { $, invoke } = window.DSApp;
  const panel = $('dev-tools'),
    list = $('dev-list'),
    message = $('dev-message'),
    auth = $('dev-code'),
    toggle = $('dev-toggle');
  let busy = false;
  // Version evidence comes from the package manager, never a project-provided script.
  async function run(operation) {
    if (busy) return;
    const ids = Array.from(list.querySelectorAll('input:checked'), (x) => x.value);
    const code = auth.value.trim();
    auth.value = '';
    if (operation === 'install' && !ids.length) {
      message.textContent = 'Choose at least one language.';
      return;
    }
    if (operation !== 'view' && !/^\d{6}$/.test(code)) {
      message.textContent = 'Enter a fresh code from your authenticator.';
      auth.focus();
      return;
    }
    busy = true;
    const now = Date.now();
    const buttons = panel.querySelectorAll('button,input');
    buttons.forEach((b) => (b.disabled = true));
    const update = () => {
      message.textContent =
        (operation === 'install' ? 'Installing and checking selected tools' : 'Checking Windows package inventory') +
        '. ' +
        Math.floor((Date.now() - now) / 1000) +
        ' seconds elapsed.';
    };
    update();
    const timer = setInterval(update, 10000);
    try {
      const data = await invoke('toolset', { operation, ids, code });
      const rows = [];
      let confirmed = 0;
      for (const t of data.catalog.filter((t) => !t.client)) {
        const row = data.rows.find((x) => x.id === t.id);
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = t.id + '@' + t.version;
        const label = document.createElement('label');
        const state =
          row?.state === 'verified'
            ? 'Version verified'
            : row?.state === 'missing'
              ? 'Not listed by Windows'
              : row?.state === 'blocked'
                ? 'Blocked'
                : row?.state === 'failed'
                  ? 'Installation failed'
                  : row?.version
                    ? 'Other version installed'
                    : 'Check unavailable';
        if (row?.state === 'verified' && ids.includes(box.value)) confirmed++;
        label.append(
          box,
          document.createTextNode(
            ' ' +
              t.name +
              ' ' +
              t.version +
              ' / ' +
              t.license +
              ' / ' +
              state +
              (row?.version ? ' (' + row.version + ')' : ''),
          ),
        );
        rows.push(label);
      }
      list.replaceChildren(...rows);
      toggle.dataset.action = data.allowed ? 'deny' : 'allow';
      toggle.textContent = data.allowed ? 'Turn off remote management' : 'Allow remote management';
      toggle.hidden = !data.linked;
      $('dev-consent').textContent = data.allowed
        ? 'Admin inventory and remote installs enabled for this paired PC.'
        : data.linked
          ? 'Remote management is off.'
          : 'Local only. Pair this PC with Admin to enable remote management.';
      message.textContent =
        operation === 'install'
          ? confirmed + ' of ' + ids.length + ' selected versions verified by Windows. Review any exceptions below.'
          : 'Inventory refreshed. Only checked tools will be installed.';
    } catch (e) {
      message.textContent = String(e);
    } finally {
      clearInterval(timer);
      busy = false;
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  panel.ontoggle = () => {
    auth.value = '';
    if (panel.open) run('view');
  };
  $('dev-refresh').onclick = () => run('view');
  $('dev-install').onclick = () => run('install');
  toggle.onclick = () => run(toggle.dataset.action);
})();
