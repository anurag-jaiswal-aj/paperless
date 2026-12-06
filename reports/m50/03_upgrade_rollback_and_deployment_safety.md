# M50 — Upgrade, Rollback & Deployment Safety

| Scenario | Current Behavior & Safeguards | Data Integrity Risk & Recovery |
|---|---|---|
| **A. Normal upgrade** | `server.js` runs `verifyReplicaSetTopology` + `acquireInstanceLease` (`replicas: 1`), no migration runner. | **HIGH** if schema changed; no pre-start migration gate. |
| **B. Failed migration** | No general runner or persistent migration state (`PENDING`/`FAILED`). | **HIGH** — partial state is undetected on restart. |
| **C. Application rollback** | `self-hosting-runbook.md` states image-only rollback is invalid after schema/data changes; requires `restore.mjs`. | **HIGH** — older image will not fail-closed against newer DB schema. |
| **D. Concurrent deployment** | `acquireInstanceLease` blocks a second `server` instance (`FATAL: Single-instance violation!`). | **MEDIUM** — relies on single-instance lease; no standalone migration lock. |
| **E. Mixed-version deployment** | Not supported (`replicas: 1`); Mongoose `ValidationError` on enum/required mismatches. | **HIGH** if ever scaled > 1 during rolling deploy. |
| **F. Backup restoration** | `restore.mjs` restores MongoDB + MinIO; no post-restore migration check. | **MEDIUM** — restored older DB needs forward migration before newer app starts. |
| **G. Background workers** | Workers run inside `server` process (`quiescenceService`, `reconciliationScheduler`). | **LOW** while single-process, **HIGH** if ever split. |
