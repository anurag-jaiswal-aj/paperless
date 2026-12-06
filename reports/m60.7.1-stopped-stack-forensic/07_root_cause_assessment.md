# M60.7.1-STOPPED-STACK-FORENSIC — Root Cause Assessment

- **Classification**: **Confirmed** — Docker Desktop / daemon shutdown on `2026-12-05T18:35:16Z–19Z` sent `SIGTERM` to all running containers. `mongo`, `minio`, and `backup` exited `0`; `server` was `SIGKILL`ed (`137`, `OOMKilled=false`) ~3s into graceful shutdown.
