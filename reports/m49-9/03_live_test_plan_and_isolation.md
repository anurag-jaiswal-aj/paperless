# M49.9 — Live Test Plan & Isolation (Awaiting Authorization)

All tests target `paperless-m49-lock-test` using fresh synthetic identifiers (never reusing M49.5 keys):

1. **Initial acquisition (`m49-9-lock-1`):** `acquireRemoteLock` creates `_locks/m49-9-lock-1.lock.json` (`IfNoneMatch: '*'`).
2. **Competing acquisition (`m49-9-lock-1`):** Second `acquireRemoteLock` fails closed with `HTTP 412` (`LOCK_CONFLICT`, `exitCode: 8`).
3. **Independent backup ID (`m49-9-lock-2`):** `acquireRemoteLock` creates `_locks/m49-9-lock-2.lock.json`.
4. **Interrupted-worker lock (`m49-9-interrupted-1`):** Acquire without release; subsequent acquire fails closed (`LOCK_CONFLICT`, `8`).
5. **Backdated retained lock (`m49-9-abandoned-1`):** Acquire with `2020-01-01T00:00:00.000Z`; subsequent acquire fails closed (`LOCK_CONFLICT`, `8`).
6. **Same-ID retry conflict & synthetic replication (`m49-9-rep-<ts>`):** First `runReplicate` succeeds (`REPLICATION_VERIFIED`, `exitCode: 0`) and retains `_locks/m49-9-rep-<ts>.lock.json`; second `runReplicate` on the same `backupDir` fails closed with `LOCK_CONFLICT` (`8`).

**Prerequisite:** Rebuild `backup` image (`docker compose -f docker-compose.staging.yml --env-file .env.m34-staging build backup`) so `paperless-backup:latest` includes M49.7/M49.8 code.
