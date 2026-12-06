# M60.7.1-STOPPED-STACK-FORENSIC — Server Exit 137 Analysis

- **`OOMKilled=false`** (`MemLimit=1073741824` = 1 GiB).
- `paperless-server` received `SIGTERM` at `18:35:16.759Z`, closed HTTP server, began stopping `ReconciliationScheduler`, received a duplicate `SIGTERM` at `18:35:19.080Z`, and was killed by `SIGKILL` at `18:35:19.784Z` (~3s after `SIGTERM`) during Docker Desktop shutdown.
