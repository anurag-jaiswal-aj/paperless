# 11 — Failure Modes and Recovery Plan

**Phase:** K.14.1.9.5

---

| Scenario | Observable Symptom | Durable State | Safe Operator Action | Unsafe Action | Retry / Resume? |
|---|---|---|---|---|---|
| Primary stepdown / Network loss | `TransientTransactionError` or `LEASE_LOST` | Atomic tx rolled back or committed; lease expires in 60s | Wait `>= 60s` if lease held, then re-run `--apply` | Deleting ledger records | Yes (forward resume) |
| Unknown commit result | Driver timeout during `withTransaction` | Either both journal+ledger updated or neither | Re-run `--apply`; query `remainingEligibleCount` | Assuming abort & deleting ledger | Yes (idempotent) |
| Process crash / `SIGKILL` | Process exits without `finally` | Lease remains until `expiresAt` (60s) | Confirm process dead, wait `>= 60s`, re-run `--apply` | Manually deleting active lease while worker alive | Yes |
| Stale worker resumes | `MigrationLeaseError` (`LEASE_LOST`) | New worker's `fenceEpoch` blocks stale `updateOne` | None; stale worker aborts safely | Disabling `txFenceSeq` | No (stale worker stops) |
| `TTLMonitor` deletes record before tx | `missingOrSkippedCount > 0` | Ledger records `REQUIRES_RECONCILIATION` | Inspect ledger `previousVacuumAt` & escalate | Ignoring `missingOrSkippedCount > 0` | Migration continues; human triage |
| `POSTCONDITION_FAILED` | Service throws `POSTCONDITION_FAILED` | Batch verification failed | **STOP** immediately and escalate | Re-running without investigation | No |
