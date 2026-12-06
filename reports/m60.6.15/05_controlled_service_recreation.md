# M60.6.15 — Controlled Service Recreation

- **Command**: `docker compose --env-file .env.staging up -d --no-deps server backup` (exit code `0`)
- **New `paperless-server`**: `49411d317106ed216cfaca0c14a87154d9fa5a0e4cf02dc089ec75f4622a51fd` (`running`, `RestartCount=0`)
- **New `paperless-backup-1`**: `691d91aadd08b97813a9fa38d2013ef7c9147ea3500d2ee2f28ab57b5dced9a3` (`running`, `RestartCount=0`)
- **Unchanged**: `paperless-mongo-1`, `paperless-minio-1`, `paperless-client-1`.
