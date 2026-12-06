# M60.6.14 — Gate 4 Readiness Matrix

| Prerequisite | Status | Notes |
| :--- | :--- | :--- |
| Server readiness | READY | `HTTP 200`, `running healthy`, `RestartCount=0` |
| MongoDB readiness | READY | `running healthy`, `paperless_staging` (`1/1/3/1`) |
| MinIO readiness | READY | `running healthy`, `paperless-staging` |
| Admin interface enabled | **BLOCKED** | `BACKUP_INTERNAL_TOKEN` unset in `.env.staging` (`HTTP 503`) |
| Backup token available | **BLOCKED** | Pending `.env.staging` update |
| Quiescence functional | **BLOCKED** | Blocked on `BACKUP_INTERNAL_TOKEN` |
| In-memory `MC_HOST_paperless` | READY | Derived in-memory at backup invocation |
| Backup spool empty | READY | `/backup/spool` empty |
| Synthetic data verified | READY | `users: 1`, `forms: 1`, `questions: 3`, `responses: 1` |
| Manifest & marker | READY | `backup/scripts/backup.mjs` verified |
