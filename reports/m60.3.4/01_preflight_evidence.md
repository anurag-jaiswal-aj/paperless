# M60.3.4 — Preflight Evidence

- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (unchanged).
- `.env.staging`: mode `600`, `1` `PAPERLESS_INGRESS_SECRET=` entry (64-char hex).
- `docker compose --env-file .env.staging ps -a` (exit `0`): `mongo`, `minio`, `server`, `client` (`127.0.0.1:5000->80/tcp`) all `Up 46 minutes (healthy)`; `minio-init` `Exited (0)`; `backup` `Up 46 minutes`.
- `paperless-minio-1` ID: `199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f` (`running healthy`).
