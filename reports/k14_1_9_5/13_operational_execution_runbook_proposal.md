# 13 — Operational Execution Runbook Proposal

**Phase:** K.14.1.9.5  
*(Proposal only — existing `docs/operations/storage-journal-retention-migration.md` was not modified.)*

---

## 1. Proposed Additions to Runbook

1. **Pre-flight Evidence:** Require `rs.status()`, `getIndexes()`, K.14.1.7+ version confirmation, and backup/snapshot ticket.
2. **CLI Syntax:** Explicitly note `parseCliArgs` rejects `--flag=value` (use `--flag value`) and `MONGO_URI` must include the target database name.
3. **Dry-Run Triage:** If `malformedCount > 0`, **STOP** and escalate before `--apply`.
4. **Apply Command:** Use `--batch-size 500` (or smaller) and `--allow-production` when `NODE_ENV=production` or DB name matches `/prod/i`.
5. **Monitoring & Stop Conditions:** Abort (`SIGTERM`) if replication lag `> 30s` sustained or on `POSTCONDITION_FAILED` / `MigrationSafeguardError`.
6. **Recovery:** Wait `>= 60s` after a crash before restarting `--apply`; inspect `REQUIRES_RECONCILIATION` ledger entries if `missingOrSkippedCount > 0`.
