# Backup Image Tooling Audit (M31)

## Scope
Audited `backup/Dockerfile`, `backup/scripts/backup.mjs`, and `backup/scripts/restore.mjs` to determine the exact external executables required by the backup and restore runtime.

## External Executables Identified

| Executable | Invoked In | Arguments / Usage |
| --- | --- | --- |
| `mongodump` | `backup/scripts/backup.mjs:234` | `['--uri=' + config.mongoUri, '--out=' + mongoDir]` |
| `mongorestore` | `backup/scripts/restore.mjs:208` | `['--drop', '--uri=' + config.mongoUri, mongoDir]` |
| `mc` | `backup/scripts/backup.mjs:244`, `backup/scripts/restore.mjs:218` | `['mirror', '--overwrite', sourceTarget, objectsDir]` / `['mirror', '--overwrite', objectsDir, destTarget]` |

## Pre-Change Dockerfile Gaps
- `backup/Dockerfile` (`FROM alpine:3.20`) only installed `bash`, `curl`, `ca-certificates`, `tzdata`, and `nodejs`.
- Neither `mongodb-tools` (`mongodump`, `mongorestore`) nor MinIO Client (`mc`) was installed in the image.
- Note: Alpine's `mc` apk package is Midnight Commander, not MinIO Client, so `mc` must be installed from the official MinIO Client binary release rather than `apk add mc`.
