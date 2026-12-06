# M60.6.16 — Backup Execution Log

- **Exit code**: `7` (`MANIFEST_FAILED`)
- **Backup ID**: `backup-2026-12-05T09-55-03-830Z-d2660608`
- **Stages completed**:
  1. Readiness check (`http://server:5000/api/health/ready`) — passed
  2. Quiescence acquire — passed
  3. Drain in-flight work — passed
  4. `mongodump` into `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608/mongo` — passed
  5. `mc mirror` from `paperless/paperless-staging` to `.../objects` — passed (`0` objects)
  6. `manifest.json` generation — **FAILED**: `Backup manifest missing required artifacts (mongo: true, objects: false)`
  7. Quiescence release — ran in `finally`
