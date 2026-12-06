# M60.6.0 — Gate 4 Execution Plan (Not Executed)

Once explicitly authorized:
1. Verify `http://127.0.0.1:5000/api/health/ready` returns `200`.
2. Execute coordinated backup:
   ```bash
   docker compose --env-file .env.staging exec -e MINIO_BUCKET=paperless-staging backup node /backup/scripts/backup.mjs
   ```
3. Verify exit code `0`, `BACKUP_COMPLETE.json` and `manifest.json` exist in `/backup/spool/<backup-id>`, and `http://127.0.0.1:5000/api/health/ready` returns `200` after quiescence release.
4. Confirm `paperless_staging` synthetic counts (`users: 1`, `forms: 1`, `questions: 3`, `responses: 1`) remain intact.
