# 12 — Production Preflight Status Matrix

**Phase:** K.14.1.9.6

---

| # | Requirement | Status | Effect on Dry-Run | Effect on Apply |
|---|---|---|---|---|
| 1 | Production identity | `UNVERIFIED — EVIDENCE REQUIRED` | Blocks | Blocks |
| 2 | Read-only credentials | `VERIFIED — FAIL` (not present in env) | Blocks | Blocks |
| 3–32 | MongoDB version, `rs.status()`, transactions, `storage_operations` & TTL index, counts, ledger, lease, app/worker versions, backup/restore, maintenance window | `UNVERIFIED — EVIDENCE REQUIRED` | Blocks | Blocks |
