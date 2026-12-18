## B. Release checks for data, screens and memory

- **B-1. Prove each write survives recovery and replay.** Inventory files, tables, queues and sync receipts. Test empty, typical and large histories. Append independent events with stable identities. Keep snapshots atomic and related changes transactional. Test interrupted writes, concurrent changes, duplicates, repeated timestamps, rollback, restart and retries. Read back the result from storage and the receiving device. Never advance a checkpoint before acknowledgment. An unchanged read must not rewrite business data.
  *Holds it:* [check] Storage and synchronization tests on isolated data for the exact release candidate.

- **B-2. Keep screens aligned with saved data.** Delay and reorder replies across accounts, Missions and views. Test failed saves, duplicate submits, reconnects, background tabs and restored rows. Preserve input, focus, selection and scroll. Reject stale results. Bound polling and stop unnecessary hidden work. Compare refreshed screens with fresh reads, including permission changes.
  *Holds it:* [check] Browser and client tests with controlled response order and real integration checks.

- **B-3. Measure memory through recovery on every release.** Sample host, commit or container limits and all visible processes before, during and after a representative workload. Measure child processes, peaks and retained growth across repeated cycles. Respect per-device policy. Defer work under pressure and test recovery without exhausting the host. Investigate sustained growth. Never terminate unrelated processes. Keep raw diagnostics private.
  *Holds it:* [check] Memory tests, pressure and recovery tests and a monitored release run.

- **B-4. Require fresh evidence for each release.** Run B-1 through B-3 on the finished candidate. Record the revision, scenarios, limits, results and remaining gaps. Block release on missing evidence, skipped required checks, stale data, unacknowledged loss or unexplained sustained memory growth. Fix, repeat and verify before publishing. Share only sanitized summaries.
  *Holds it:* [check] Release review against the exact tested revision.

## Before you call it done

Every release requires the current Tower result for memory, data integrity, read-back, screen refresh
and end-to-end synchronization. A prior version or a partial test pass cannot substitute for this result.

1. Verify writes and replay, screen consistency and memory recovery on this revision (B-1 through B-4).
