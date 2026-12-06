# M60.7.1-STOPPED-STACK-FORENSIC — Shutdown Timeline

- `2026-12-05T18:35:16.406Z`: `paperless-backup-1` exited (`ExitCode=0`)
- `2026-12-05T18:35:16.458Z`: `paperless-minio-1` exited (`ExitCode=0`)
- `2026-12-05T18:35:16.759Z`: `paperless-server` received `SIGTERM` (`shutdown.initiated`)
- `2026-12-05T18:35:17.214Z`: `paperless-mongo-1` completed clean WiredTiger + `mongod` shutdown (`ExitCode=0`)
- `2026-12-05T18:35:19.080Z`: `paperless-server` received duplicate `SIGTERM`
- `2026-12-05T18:35:19.784Z`: `paperless-server` terminated with `SIGKILL` (`ExitCode=137`, `OOMKilled=false`)
