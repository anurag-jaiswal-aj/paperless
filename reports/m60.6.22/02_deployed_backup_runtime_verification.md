# M60.6.22 — Deployed Backup Runtime Verification

- **Container**: `/paperless-backup-1` (`abd3f9434c052d357ac84fa8cf6f401bc180c4fa1058f9be738bd2a572b83fea`, image `sha256:9ab4f5a0922bd551f5617bcbf90184cdeb6a74c44b3f97e5f096f45ebfcf13a2`), `running`, `RestartCount=0`.
- **Deployed `/backup/scripts/backup.mjs` SHA-256**: `87a42e6020bb883c19145d2b34f0ba6acaa62003acd86668de058cbffbe4d675` (exact match with local M60.6.20 source).
- **Other services**: `paperless-server`, `paperless-mongo-1`, `paperless-minio-1` untouched (`RestartCount=0`).
