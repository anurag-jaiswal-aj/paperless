# M60.6.0 — Quiescence & Consistency Assessment

- `backup.mjs` verifies `server` `/api/health/ready` (`200`), enters application quiescence (draining in-flight transactions/uploads), captures MongoDB + MinIO, and releases quiescence in `finally`.
- Expected downtime/quiescence: brief read-only/quiesced window during `backup.mjs` execution (seconds on synthetic dataset).
