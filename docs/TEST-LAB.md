# Test Lab for browser builds

This opt-in preview uses the organization's own Admin and a separate HTTPS host per build. It serves reviewed static files only. It cannot start a backend, execute an installer or provide a production database.

## Tester

Sign in to Admin and open Requirements for your Mission. In UAT expand the assigned story and select **Open test build**. Check the build identifier, use sample data and return to the original tab. Send build feedback to add a comment to that story. Use the separate acceptance checks to mark pass or fail. A failure with a note creates an Inbox bug. Feedback itself never releases anything.

Access lasts at most 15 minutes. Reopen from Admin after expiry. Revocation blocks further network reads. Files already loaded in a browser can still run. Never publish secrets or real customer data.

## Administrator

1. Use the organizational Admin with HTTPS. Enable Agile and Mission Requirements. Assign the Tester role, send the story to UAT and invite only those testers by account ID. Use a new story for each build so earlier acceptance marks stay separate.
2. Review the static distribution and approve its use for testing. Prepare a private file outside the repository. Use the real story and account IDs from your own installation.

```json
{"admin":"https://admin.example.org","plans":[{
  "origin":"https://build17.preview.example.net","story":"STORY_ID","testers":["ACCOUNT_ID"],
  "root":"./reviewed-static","paths":["index.html","style.css","src/game.js"]
}]}
```

3. Run `node tools/pack-lab.mjs plan.json new-pack.json`. Include every required asset by name. Keep both files private. The maximum total is 23 MiB before encoding and 32 MiB packaged.
4. Route each dedicated, previously unused hostname through trusted TLS termination to the same Admin process. Preserve Host, reject unknown hosts at the proxy and disable caching. Never map the preview to an Admin path, reuse a hostname across builds or expose the pack as a static file. Mount it read-only outside the web root and set `DREAMSUITE_TEST_LAB` to its absolute filename. Restart Admin during a maintenance window. Sessions are in memory and require one instance.
5. Verify a direct URL denies access, an assigned tester can launch and a different user cannot. Confirm feedback on the correct story. Removing the Tester role or moving the story out of UAT blocks new reads. Remove preview DNS and proxy routes before disabling the pack. Removing the setting and restarting clears the lab.

The pack is an operator configuration. The client portal does not gain access to Admin. Preview launch is limited to signed-in Mission Testers. This does not replace final acceptance, release or deployment controls.
