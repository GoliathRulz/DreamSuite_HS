// Official setup links and the fixed list of Windows installers.
// Flow: pick a client, review its source and authenticate once, then sign in and connect.
// Works with: app-security.js, index.html and commands/client_installs.rs.
window.clientGuides = function ($, invoke, agents) {
  // Keep install choices outside the refreshed connection rows so progress survives a heartbeat.
  const guides = {
    claudecode: [
      'Claude Code',
      'Anthropic.ClaudeCode',
      'Open a new terminal in the Mission folder. Run claude and sign in. Use the Claude Code row, including for the desktop Code tab set to Local.',
    ],
    codex: [
      'Codex CLI',
      'OpenAI.Codex',
      'Open a new terminal in the Mission folder. Run codex and sign in. The desktop app can prove a connection separately from a Crew worker.',
    ],
    antigravity: [
      'Antigravity CLI',
      'Google.AntigravityCLI',
      'Open a fresh terminal in the Mission folder, run agy and follow the Google sign-in prompts. Choose the Antigravity CLI row.',
    ],
    gemini: [
      'Gemini CLI',
      '@google/gemini-cli',
      'Legacy client. Google is moving to Antigravity. For existing setups install Node.js LTS first, open a new terminal in the Mission folder, run gemini and sign in if your account supports it.',
    ],
    claude: [
      'Claude desktop',
      '',
      'Install Claude and sign in. Use the desktop chat row only if your chat supports local tools. For the local Code tab use Claude Code instead.',
    ],
    lmstudio: [
      'LM Studio',
      '',
      'Start LM Studio, load a tool-capable local model and open its integrations. Select LM Studio in Connections.',
    ],
    ollama: [
      'Ollama',
      '',
      'Install and start Ollama on this PC. In Crew, open Local models and downloads and pick a supported model. Return to Connections to check Ollama. This uses the local model service and needs no MCP proof.',
    ],
  };
  const panel = $('client-guide');
  const pick = $('client-choice');
  const action = $('client-install');
  const message = $('client-progress');
  let installing = false;
  // Open only an allowlisted vendor page with the operating system browser.
  async function site(which) {
    try {
      await invoke('setup_fix_open', { which });
    } catch (e) {
      message.textContent = String(e);
    }
  }
  // Keep sign-in, configuration and evidence of a working connection distinct.
  function showClient(id) {
    if (installing || !Object.hasOwn(guides, id)) return;
    pick.value = id;
    const [name, pkg, steps] = guides[id];
    action.hidden = !pkg;
    action.textContent = 'Install ' + name;
    $('client-site').textContent = name + ' official site';
    $('client-node').hidden = id !== 'gemini';
    $('client-google').hidden = !['gemini', 'antigravity'].includes(id);
    $('client-migrate').hidden = id !== 'gemini';
    $('client-after').textContent = steps;
    $('client-connect').hidden = id === 'ollama';
    $('client-source').textContent = pkg
      ? (id === 'gemini' ? 'npm for this Windows user' : 'Windows Package Manager') +
        ' / ' +
        pkg +
        '. Installing accepts the package terms. Review the official site first.'
      : 'Use the official site to install this app.';
    message.textContent = '';
    $('client-auth').hidden = !pkg;
    $('client-code').value = '';
  }
  for (const [id, [name]] of Object.entries(guides))
    pick.add(
      new Option(name + (id === 'gemini' ? ' (legacy)' : id === 'antigravity' ? ' (recommended for Gemini)' : ''), id),
    );
  pick.onchange = () => showClient(pick.value);
  $('client-migration-site').onclick = () => site('gemini-migration');
  $('client-migrate').onclick = () => {
    if (installing) return;
    showClient('antigravity');
    pick.focus();
  };
  $('client-site').onclick = () => site(pick.value);
  $('client-node').onclick = () => site('node-lts');
  action.onclick = async () => {
    if (installing) return;
    const agent = pick.value;
    const input = $('client-code');
    const code = input.value.trim();
    input.value = '';
    if (!/^\d{6}$/.test(code)) {
      message.textContent = 'Enter a fresh 2FA Auth Code here to install.';
      input.focus();
      return;
    }
    installing = true;
    action.disabled = pick.disabled = input.disabled = true;
    const start = Date.now();
    const update = () => {
      message.textContent =
        'Installing ' +
        guides[agent][0] +
        '. Waiting for the package manager. ' +
        Math.floor((Date.now() - start) / 1000) +
        ' seconds elapsed.';
    };
    update();
    const timer = setInterval(update, 10000);
    try {
      message.textContent = await invoke('client_install', { agent, code });
      await agents();
    } catch (e) {
      message.textContent = String(e);
    } finally {
      clearInterval(timer);
      installing = false;
      action.disabled = pick.disabled = input.disabled = false;
    }
  };
  showClient('claudecode');
  // Offer the matching setup guide beside every provider, including local model services.
  function addGuide(container, id) {
    if (!Object.hasOwn(guides, id)) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = 'Setup guide';
    button.setAttribute('aria-label', 'Setup guide for ' + guides[id][0]);
    button.onclick = () => {
      panel.open = true;
      showClient(id);
      panel.scrollIntoView({ block: 'nearest' });
      (installing ? message : pick).focus();
    };
    container.append(button);
  }
  addGuide($('ollama-row').querySelector('.agent__btns'), 'ollama');
  return addGuide;
};
