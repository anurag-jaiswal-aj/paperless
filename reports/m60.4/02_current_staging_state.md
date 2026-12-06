# M60.4 — Current Staging State

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (unchanged).
- `.env.staging`: mode `600`, `1` `PAPERLESS_INGRESS_SECRET=` entry.
- `docker compose --env-file .env.staging ps -a` (exit `0`): `mongo`, `minio`, `server`, `client` (`127.0.0.1:5000->80/tcp`) all `Up 54 minutes (healthy)`; `minio-init` `Exited (0)`; `backup` `Up 54 minutes`.
- **Retained MinIO Limitation**: `paperless-minio-1` was recreated during M60.3 (`004b9953...` -> `199c4da4...`); `paperless_minio_data` remains mounted at `/data` and `healthy`, exact recreation cause unknown, object-level integrity not yet established.
