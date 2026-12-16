// DATA CONNECTION: the Data screen's card for the open Mission's read-only link to a Databricks SQL warehouse or a
// Snowflake account. Shows the setting (never the token) and whether the vault holds the token it needs; Save and
// Remove need the 2FA Auth Code, since the setting says where the token goes; Connection check runs one SELECT 1.
// Flow: the Data tab opening (linetab 'data') calls load -> data_conn_view; Save -> data_conn_set with the setting;
// Remove -> data_conn_set with none; Connection check -> data_conn_check.
// Works with: src-tauri/src/commands/data.rs (the commands), src-tauri/src/dataconn.rs (the checks), ui/index.html
// (#dt-dc), docs/DATA.md.
(function () {
  'use strict';
  const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  const $ = (id) => document.getElementById(id);

  // Relabels the form for the service picked: Snowflake has a role and a database, Databricks a catalog.
  function relabel() {
    const snow = $('dt-dc-kind').value === 'snowflake';
    $('dt-dc-role-l').hidden = !snow;
    $('dt-dc-wh-l').textContent = snow ? 'Warehouse' : 'Warehouse id';
    $('dt-dc-db-l').textContent = snow ? 'Database' : 'Catalog';
    $('dt-dc-host').placeholder = snow ? 'myorg-account.snowflakecomputing.com' : 'dbc-1234.cloud.databricks.com';
  }

  // Reads the open Mission's setting and fills the card.
  async function load() {
    if (!invoke || !$('dt-dc')) return;
    try {
      const v = await invoke('data_conn_view');
      const c = v.conn || { kind: 'databricks', host: '', warehouse: '', role: '', database: '', schema: '' };
      $('dt-dc-kind').value = c.kind;
      $('dt-dc-host').value = c.host;
      $('dt-dc-wh').value = c.warehouse;
      $('dt-dc-role').value = c.role || '';
      $('dt-dc-db').value = c.database || '';
      $('dt-dc-schema').value = c.schema || '';
      relabel();
      $('dt-dc-check').disabled = !v.conn;
      $('dt-dc-remove').disabled = !v.conn;
      if (!v.mission) $('dt-dc-n').textContent = 'Open a Mission first';
      else if (!v.conn) $('dt-dc-n').textContent = 'Not set up';
      else if (!v.has_key) $('dt-dc-n').textContent = 'Add ' + v.key + ' to the Key vault';
      else $('dt-dc-n').textContent = 'Set up';
    } catch (err) {
      $('dt-dc-n').textContent = '';
      $('dt-dc-msg').textContent = String(err);
    }
  }

  // The setting as typed, trimmed; the app checks it again before it is kept.
  function typed() {
    const snow = $('dt-dc-kind').value === 'snowflake';
    return {
      kind: $('dt-dc-kind').value,
      host: $('dt-dc-host').value.trim().toLowerCase(),
      warehouse: $('dt-dc-wh').value.trim(),
      role: snow ? $('dt-dc-role').value.trim() : '',
      database: $('dt-dc-db').value.trim(),
      schema: $('dt-dc-schema').value.trim(),
    };
  }

  // Saves the setting (conn) or removes it (null) with the code typed, then reloads the card.
  async function save(conn) {
    const code = $('dt-dc-code').value.trim();
    if (!/^\d{6}$/.test(code)) {
      $('dt-dc-msg').textContent = 'Type the 6-digit 2FA Auth Code first.';
      $('dt-dc-code').focus();
      return;
    }
    try {
      await invoke('data_conn_set', { conn, code });
      $('dt-dc-code').value = '';
      $('dt-dc-msg').textContent = conn ? 'Saved. Run the Connection check to prove it.' : 'Removed.';
      load();
    } catch (err) {
      $('dt-dc-msg').textContent = String(err);
    }
  }

  // Hooks up the card once the page is ready.
  function wire() {
    if (!$('dt-dc')) return;
    $('dt-dc-kind').addEventListener('change', relabel);
    $('dt-dc-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      save(typed());
    });
    $('dt-dc-remove').addEventListener('click', () => save(null));
    $('dt-dc-check').addEventListener('click', async () => {
      const b = $('dt-dc-check');
      b.disabled = true;
      $('dt-dc-msg').textContent = 'Checking...';
      try {
        $('dt-dc-msg').textContent = await invoke('data_conn_check');
      } catch (err) {
        $('dt-dc-msg').textContent = String(err);
      } finally {
        b.disabled = false;
      }
    });
    document.addEventListener('linetab', (e) => {
      if (e.detail === 'data') load();
    });
    relabel();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
