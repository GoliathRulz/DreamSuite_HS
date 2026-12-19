// Optional personal learning records inside a customer's existing authenticated Admin.
// Flow: copy a short bookmark, resume a public exercise, display awards or forget the record.
// Works with: home.html, lib/learning.mjs and the guest campus.
(() => {
  const $ = (id) => document.getElementById('learning' + id);
  const titles = [
    '',
    'Solo Dreamer',
    'Solo plus Admin',
    'From Vibe to Reactive',
    'Build Your Crew',
    'Crew and Clients',
    'Shields Up',
    'PostgreSQL',
    'Encrypted JSON',
    'Talk to Your AI',
    'Design with AI',
    'Trust but Check',
    'AI Safety for Builders',
    'Your AI Crew',
    'Bring Your Project Aboard',
    'Fix It Friday',
    'Build for Everyone',
    'A Mission from your phone',
    'Solo Local Only',
    'Choosing a programming language',
    'DreamSuite Admin and the Harness Console',
    'User Acceptance Testing with Test Lab',
    'Private art and crew handoffs',
  ];
  const badges = {
    orbit: 'Orbit Scout',
    pilot: 'Solo Pilot',
    code: 'Code Pathfinder',
    signal: 'Signal Ranger',
    shield: 'Shield Keeper',
    nova: 'Supernova',
  };
  const node = (tag, t) => {
    const n = document.createElement(tag);
    n.textContent = t;
    return n;
  };
  let busy = false;
  // Only course and lesson numbers appear in the local URL fragment.
  function row({ course, lesson, step, done }) {
    const title = course === 101 ? 'DreamSuite 101' : course >= 201 ? 'Governance ' + (course - 100) : titles[course];
    const section = node('article', '');
    section.append(node('h3', title));
    if (done) {
      const type =
        { 18: 'pilot', 19: 'code', 101: 'nova', 201: 'shield', 202: 'nova', 17: 'signal' }[course] ||
        Object.keys(badges)[course % 6];
      const badge = node('img', '');
      badge.src = '/web/awards/' + type + '.svg';
      badge.alt = '';
      badge.width = 92;
      badge.height = 105;
      const cert = node('details', '');
      cert.append(
        node('summary', 'View practice certificate'),
        node('h4', "Dreamer's University"),
        node(
          'p',
          'Practice completed for ' +
            title +
            '. Self-reported learning record. No professional or security authorization.',
        ),
      );
      section.append(badge, node('strong', badges[type] + ' / completed'), cert);
    }
    const link = node(
      'a',
      done ? 'Revisit course' : 'Resume ' + (lesson ? 'lesson ' + lesson : step ? 'exercise ' + (step + 1) : 'course'),
    );
    const hash =
      course >= 201
        ? 'governance=' + (course - 100)
        : 'course=' + course + (lesson ? '&lesson=' + lesson : '') + (!done && step ? '&step=' + step : '');
    link.href = 'https://dreamsuitehe.com/university/#' + hash;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const forget = node('button', 'Forget ' + title);
    forget.type = 'button';
    forget.onclick = () => {
      if (confirm('Delete this course bookmark and award from your account?'))
        load({ action: 'forget', code: 'DU1-' + course + '-0-0-0' });
    };
    section.append(link, document.createTextNode(' '), forget);
    return section;
  }
  // Wait for sign-in and only read records when the learner opens this panel.
  async function load(args = {}) {
    if (busy) return;
    busy = true;
    try {
      await window.Suite.who;
      const items = await window.Suite.invoke('web_learning', args);
      $('-list').replaceChildren(...items.map(row));
      $('-status').textContent = items.length ? items.length + ' saved on this Admin server.' : 'No courses saved yet.';
      if (args.action === 'save') $('-code').value = '';
    } catch (e) {
      $('-list').replaceChildren();
      $('-status').textContent = String(e);
    } finally {
      busy = false;
    }
  }
  $('').ontoggle = () => {
    if ($('').open) load();
    else {
      $('-list').replaceChildren();
      $('-code').value = '';
    }
  };
  $('-form').onsubmit = (e) => {
    e.preventDefault();
    load({ action: 'save', code: $('-code').value.trim() });
  };
})();
