# M60.6.0 — Failure & Recovery Matrix

| Failure Condition | Behavior | Recovery |
| :--- | :--- | :--- |
| Quiescence or `/api/health/ready` fails | `backup.mjs` aborts before dump | Inspect `server` logs; do not proceed to Gate 5 |
| `mongodump` or MinIO mirror fails | `BACKUP_COMPLETE.json` not written; quiescence released in `finally` | Leave partial dir un-restored; diagnose before retry |
