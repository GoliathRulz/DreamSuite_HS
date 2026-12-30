// Flow: Show the current setup state and submit the selected installation choices.
// Works with: the local setup service in start.mjs.
// SHAAG setup's page. Every value from the server is written with textContent, never as markup. Every POST carries
// the page's own header and JSON.
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // Create an HTML element with the supplied content.
  function h(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = String(text); return el; }
  // Display feedback for the current operation.
  function status(t) { $('status').textContent = t || ''; }
  // Submit the request and read the server response.
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Harness-Setup': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  // Create a paragraph of setup instructions.
  function para(text, cls) { return h('p', cls, text); }
  // Display a literal command or configuration value.
  function code(text) { return h('pre', null, text); }
  // Build a list of setup choices.
  function list(items, ordered) { var l = h(ordered ? 'ol' : 'ul'); items.forEach(function (t) { l.appendChild(typeof t === 'string' ? h('li', null, t) : (function () { var li = h('li'); li.appendChild(t); return li; }())); }); return l; }
  // Create a link to a setup resource.
  function link(text, href) { var a = h('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
  // Create a button for the supplied action.
  function button(text, fn, ghost) { var b = h('button', ghost ? 'ghost' : null, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  // Readable explanations for rejected requests.
  var REASONS = { 'install-first': 'Install the kit first (step 2).', 'not-a-repository': 'The folder is not the top of a git repository: run git init there first.', downgrade: 'The installed kit is newer than this one. Use the newer kit.', 'run-from-the-kit': 'This setup runs from the installed kit, so it cannot reinstall itself: run the setup from the unzipped kit to upgrade.', name: 'Give the project a name.', branch: 'The branch name has characters a branch cannot have.', marker: 'The production marker is an environment variable name in capitals, like APP_PRODUCTION.', site: 'The site address is an http or https address, and the health address a path starting with /.', 'no-pages': 'No pages were found to review.', ai: 'The AI roles were not saved:' };
  // Handle the next step after a response.
  function after(j) { if (!j.ok) { status((REASONS[j.reason] || 'That did not work: ' + (j.reason || j.status)) + (j.detail ? ' ' + j.detail : '')); return; } status(''); load(); }

  // What each step asks, in plain words. `s` is the step as the server read it from the repository.
  var HOW = {
    devices: function (s, box) {
      box.appendChild(para('A project with pages is looked at the way people hold it: every precheck and gate opens your pages as phones (upright and sideways), tablets, laptops and desktops, measures them against the Adaptive Framework\'s rules and keeps a picture of each (harness/adaptive/README.md). The pictures show on the Admin\'s Device review tile.'));
      if (s.state === 'done') return;
      box.appendChild(para('This writes adaptive.config.mjs (your pages in ' + ((s.ui && s.ui.folder) || '?') + '; never over one you have), the ' + 'check:devices script and suite, the playtest script (the play tester), and adaptive-report/ and playtest-report/ in .gitignore.'));
      box.appendChild(button('Set up device review', function () { post('/api/devices', {}).then(function (j) { if (j.ok && j.needs) status('Done. It needs Playwright\'s Chromium once: ' + j.needs); else after(j); if (j.ok) load(); }); }));
    },
    machine: function (s, box) {
      box.appendChild(para('The kit needs Node 20 or later (22.15 or later keeps passes between runs), git, and the project folder as the top of a git repository.'));
      if (s.state !== 'done') box.appendChild(list(['Install Node from nodejs.org (the LTS version) and git from git-scm.com.', 'In the project folder, run: git init', 'Then reload this page.'], true));
    },
    install: function (s, box) {
      box.appendChild(para('This copies the kit into harness/ and adds its settings, gate workflow, pull request template, agent rules file and scripts. It shows you every file first and changes nothing until you say so. An upgrade keeps your own settings.'));
      var out = h('div');
      box.appendChild(button('Show what it will write', function () {
        post('/api/install', { dry: true }).then(function (j) {
          if (!j.ok) return after(j);
          out.replaceChildren();
          out.appendChild(para((j.from ? 'Upgrade from ' + j.from : 'A new install') + ' to ' + j.to + ':'));
          out.appendChild(list(j.rows.length ? j.rows.map(function (r) { return r.file + ': ' + r.what; }) : ['nothing to do']));
          (j.changes || []).forEach(function (c) { (c.byHand || []).forEach(function (x) { out.appendChild(para('By hand after this upgrade (' + c.version + '): ' + x, 'small')); }); });
          if (j.rows.length) out.appendChild(button('Install it', function () { post('/api/install', { dry: false }).then(after); }));
        });
      }, true));
      box.appendChild(out);
    },
    project: function (s, box) {
      box.appendChild(para('Its name shows on the Admin and the Console. The branch is the one your changes merge into. The production marker is an environment variable only your live server sets: the checks refuse to run where it is set, so they can never empty a live folder.'));
      var f = h('form');
      [['project', 'Project name', s.project], ['branch', 'Main branch', s.branch], ['marker', 'Production marker (optional, for example APP_PRODUCTION)', s.marker]].forEach(function (x) {
        var l = h('label', null, x[1]); var i = h('input'); i.name = x[0]; i.value = x[2] || ''; l.appendChild(i); f.appendChild(l);
      });
      var b = h('button', null, 'Save'); b.type = 'submit'; f.appendChild(b);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); post('/api/project', { project: f.project.value, branch: f.branch.value, marker: f.marker.value }).then(after); });
      box.appendChild(f);
    },
    tiles: function (s, box) {
      box.appendChild(para('The Admin home shows a tile for each part. Tick the ones you want. Parts marked "later" are in the plan and arrive with a later kit version; you can tick them now and they appear when they land. You can add your own tiles at any time (harness/admin/README.md says how).'));
      var f = h('form');
      s.tiles.forEach(function (t) {
        var l = h('label', 'choice'); var c = h('input'); c.type = 'checkbox'; c.value = t.id; c.checked = t.on;
        l.appendChild(c); var w = h('span'); w.appendChild(h('b', null, t.name + (t.ready ? '' : ' (later)'))); w.appendChild(document.createTextNode(': ' + t.line)); l.appendChild(w); f.appendChild(l);
      });
      f.appendChild(para('Your live site, if it is up yet: Security asks it the way a stranger would, Server health asks its health address every minute, and Page errors takes reports from it. Leave it empty until you have one.'));
      [['url', 'Live site address (for example https://example.org)', (s.site && s.site.url) || ''], ['health', 'Health address on it (optional, for example /health)', (s.site && s.site.health) || '']].forEach(function (x) {
        var l = h('label', null, x[1]); var i = h('input'); i.name = x[0]; i.value = x[2]; i.autocomplete = 'off'; l.appendChild(i); f.appendChild(l);
      });
      var b = h('button', null, 'Save the tiles'); b.type = 'submit'; f.appendChild(b);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); var on = []; f.querySelectorAll('input[type=checkbox]').forEach(function (c) { if (c.checked) on.push(c.value); }); post('/api/tiles', { on: on, site: { url: f.url.value, health: f.health.value } }).then(after); });
      box.appendChild(f);
    },
    owner: function (s, box) {
      box.appendChild(para('The owner is the one account that runs the Admin. You make it on the Admin itself, so your password never passes through this setup.'));
      box.appendChild(list(['Open a second terminal in the project folder and run the line below. Leave it running.', 'It prints a one-time setup code (good for 60 minutes). Open http://127.0.0.1:8787/console/ in your browser.', 'Type the code, an owner name and a password of 12 characters or more.', 'Add the key it shows to an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and the like), type the 6-digit code back.', 'Come back here: this step turns done by itself.'], true));
      box.appendChild(code('npm run harness:admin'));
      box.appendChild(button('I made it: check again', load, true));
    },
    runner: function (s, box) {
      box.appendChild(para('Your checks run before every merge. Pick where. You can change it later with one repository variable, and the checks are the same wherever they run.'));
      var f = h('form');
      [['hosted', 'The CI host\'s own machines', 'Nothing to install. You pay the CI host by the minute after its free allowance.'],
        ['local', 'A machine of yours', 'A desktop or a spare computer. No minute charges; it must stay on and signed in, and it gets its own user with no admin rights.'],
        ['cloud', 'A second cloud server', 'A small Linux server you rent, used for nothing else, always on. Never the server your app runs on.']].forEach(function (x) {
        var l = h('label', 'choice'); var r = h('input'); r.type = 'radio'; r.name = 'runner'; r.value = x[0]; r.checked = s.runner === x[0];
        l.appendChild(r); var w = h('span'); w.appendChild(h('b', null, x[1])); w.appendChild(document.createTextNode(': ' + x[2])); l.appendChild(w); f.appendChild(l);
      });
      var b = h('button', null, 'Save'); b.type = 'submit'; f.appendChild(b);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); var c = f.querySelector('input[name=runner]:checked'); if (!c) return status('Pick one first.'); post('/api/runner', { runner: c.value }).then(after); });
      box.appendChild(f);
      if (s.runner === 'local' || s.runner === 'cloud') {
        box.appendChild(para('On a machine running Ubuntu Server 24.04 (x64, a spare computer or a small cloud server used for nothing else), one script sets the runner up: its own user with no admin rights, a firewall, updates and the service. harness/runner/RUNNER.md has every setting.'));
        box.appendChild(list(['On GitHub, open the repository\'s Settings, Actions, Runners, New self-hosted runner, pick Linux and x64. Copy the version and the hash from its curl and shasum lines (they are not secrets).', 'Copy harness/runner/linux-runner-setup.sh to that machine and run the line below there, with your values. For a cloud server, set SSH_FROM to the address range you connect from, or nothing can reach it by SSH.', 'It asks for the registration token from the same GitHub page in the terminal, hidden. Never paste the token in a chat or a file.', 'In Settings, Secrets and variables, Actions, Variables, add HARNESS_RUNNER with the value own.', 'Never put deploy keys or production secrets on that machine.'], true));
        box.appendChild(code('sudo REPO_URL=https://github.com/<owner>/<repo> RUNNER_VERSION=<x.y.z> RUNNER_SHA256=<hash> RUNNER_LABELS=harness bash linux-runner-setup.sh'));
      }
    },
    ai: function (s, box) {
      var a = s.ai, c = a.config, NAMES = { claude: 'Claude', gemini: 'Gemini', openai: 'OpenAI' };
      box.appendChild(para('Pick which AI does each job. You can use one for everything or a different one per job, and change it any time in ai.roles.json. You type the model name from your provider\'s own docs.'));
      box.appendChild(para('Your API keys never go in this page or in any file. Each one goes in an environment variable on the machines that use it (the runner and your agents); here you only name the variable.', 'muted'));
      a.problems.forEach(function (p) { box.appendChild(para(p, 'warnline')); });
      var f = h('form');
      a.providers.forEach(function (name) {
        var p = c.providers[name] || {};
        var fs = h('fieldset'); fs.appendChild(h('legend', null, NAMES[name] || name));
        [['model', 'Model name (blank if you do not use ' + (NAMES[name] || name) + ')', p.model || ''], ['keyEnv', 'Environment variable that holds its key', p.keyEnv || a.keyEnv[name]]].forEach(function (x) {
          var l = h('label', null, x[1]); var i = h('input'); i.name = name + '.' + x[0]; i.value = x[2]; i.autocomplete = 'off'; i.spellcheck = false; l.appendChild(i); fs.appendChild(l);
        });
        f.appendChild(fs);
      });
      // Apply the selected option to the setup.
      function pick(label, nameAttr, value, blank) {
        var l = h('label', null, label); var sel = h('select'); sel.name = nameAttr;
        [[ '', blank ]].concat(a.providers.map(function (n) { return [n, NAMES[n] || n]; })).forEach(function (o) { var op = h('option', null, o[1]); op.value = o[0]; op.selected = (value || '') === o[0]; sel.appendChild(op); });
        l.appendChild(sel); return l;
      }
      f.appendChild(pick('One AI for every job (optional)', 'all', c.all, 'No: I pick per job'));
      a.roles.forEach(function (r) { f.appendChild(pick(r.name + ': ' + r.line, 'role.' + r.id, c.roles[r.id], 'The one for every job')); });
      var b = h('button', null, 'Save the AI roles'); b.type = 'submit'; f.appendChild(b);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var body = { all: f.all.value || null, providers: {}, roles: {} };
        a.providers.forEach(function (n) { body.providers[n] = { model: f.elements[n + '.model'].value, keyEnv: f.elements[n + '.keyEnv'].value }; });
        a.roles.forEach(function (r) { var x = f.elements['role.' + r.id].value; if (x) body.roles[r.id] = x; });
        post('/api/ai', body).then(after);
      });
      box.appendChild(f);
      box.appendChild(para('Then, in a terminal where the key variables are set, prove each key and model with one tiny ask:'));
      box.appendChild(code('npm run harness:ai -- check --live'));
    },
    github: function (s, box) {
      if (!s.gh) { box.appendChild(para('Push the project to a GitHub repository first (git remote add origin ..., then git push), then reload this page.')); return; }
      var base = 'https://github.com/' + s.gh.owner + '/' + s.gh.repo;
      box.appendChild(para('Four settings on GitHub, each a link to its own page:'));
      box.appendChild(list([
        (function () { var w = h('span'); w.appendChild(link('Labels', base + '/labels')); w.appendChild(document.createTextNode(': make a label named ready-for-ci. A pull request runs the gate only once it has it, so you spend CI minutes once per change.')); return w; }()),
        (function () { var w = h('span'); w.appendChild(link('Branches', base + '/settings/branches')); w.appendChild(document.createTextNode(': protect your main branch and make the check named harness-gate required.')); return w; }()),
        (function () { var w = h('span'); w.appendChild(link('Secrets', base + '/settings/secrets/actions')); w.appendChild(document.createTextNode(': on the Console, make a runner key (it needs a fresh authenticator code), then add it here as the secret HARNESS_KEY. Never paste it in a chat.')); return w; }()),
        (function () { var w = h('span'); w.appendChild(link('Variables', base + '/settings/variables/actions')); w.appendChild(document.createTextNode(': add HARNESS_URL, the https address where your Admin answers (behind your https proxy).')); return w; }()),
      ], true));
      box.appendChild(button('I set all four', function () { post('/api/github', {}).then(after); }));
    },
    proof: function (s, box) {
      box.appendChild(para('The kit\'s own selftest installs the kit into a scratch repository on this machine and runs it there: the settings, the pass keeping, the Console, the Admin, the Team board and the installer. It takes a minute or two. When it passes, the setup writes harness/SETUP-REPORT.md with everything set here (never a secret).'));
      var out = h('div');
      box.appendChild(button('Run the proof', function () {
        status('Running the selftest...');
        post('/api/proof', {}).then(function (j) {
          if (!j.ok) return after(j);
          status(j.passed ? 'The proof passed.' : 'The proof did not pass: the last lines are below.');
          out.replaceChildren(); out.appendChild(code(j.tail || ''));
          if (j.passed) load();
        });
      }));
      box.appendChild(out);
    },
  };

  // Render the current setup step and its controls.
  function draw(j) {
    $('target').textContent = j.target;
    var ol = $('steps'); ol.replaceChildren();
    var current = null;
    j.steps.forEach(function (s) {
      var li = h('li', 'step ' + s.state);
      if (!current && s.state === 'todo') { current = s.id; li.classList.add('current'); }
      var t = h('h2'); t.appendChild(h('span', null, s.title)); t.appendChild(h('span', 'state ' + s.state, s.state === 'done' ? 'done' : s.state === 'later' ? 'later' : 'to do'));
      li.appendChild(t);
      li.appendChild(h('p', 'detail', s.detail));
      var box = h('div', 'how');
      if (s.state !== 'done' || s.id === 'tiles' || s.id === 'runner' || s.id === 'project') HOW[s.id](s, box);
      if (s.state === 'done' && box.children.length) { var d = h('details'); d.appendChild(h('summary', null, 'Change it')); d.appendChild(box); li.appendChild(d); }
      else li.appendChild(box);
      ol.appendChild(li);
    });
    if (!current) {
      var end = h('li', 'step done');
      end.appendChild(h('h2', null, 'All set'));
      end.appendChild(para('Every step is done. Your Admin is at http://127.0.0.1:8787/ while npm run harness:admin runs. Read harness/HARNESS.md, harness/LESSONS.md and harness/admin/README.md before the first change. You can close this page and stop the setup with Ctrl+C.'));
      ol.appendChild(end);
    }
  }

  // Fetch initial settings for the setup page.
  function load() {
    return fetch('/api/steps', { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); }).then(function (j) {
      if (j.status === 401) { $('locked').hidden = false; $('walk').hidden = true; return; }
      $('locked').hidden = true; $('walk').hidden = false;
      draw(j);
    }).catch(function () { status('The setup stopped. Run it again in the terminal.'); });
  }

  // Open the requested setup view or resource.
  function open(codeText) { return post('/api/open', { code: codeText }).then(function (j) { if (!j.ok) { status(j.reason === 'stopped' ? 'Too many wrong codes: the setup stopped. Run it again for a new code.' : 'That code is not the one the terminal printed.'); $('locked').hidden = false; return; } status(''); load(); }); }

  $('open-form').addEventListener('submit', function (ev) { ev.preventDefault(); open(ev.target.code.value.trim()); });
  var frag = window.location.hash.slice(1);
  if (frag) { history.replaceState(null, '', '/'); open(frag); } else load();
}());
