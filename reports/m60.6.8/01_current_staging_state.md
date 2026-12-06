# M60.6.8 — Current Staging State

- **Handover SHA-256**: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (`PROJECT_CONTEXT_HANDOVER.md`) — intact
- **`.env.staging` mode**: `600`
- **`git diff --check`**: exit code `0`
- **Application readiness (`http://127.0.0.1:5000/api/health/ready`)**: `HTTP 502` (`502 Bad Gateway` from nginx)
- **`/backup/spool`**: empty (`total 8`, `.` and `..` only)

## Container States

| Container | ID | Image | Status | Health | RestartCount |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/paperless-server` | `05e0797591defb8108fc42f3fb7caad6acbc202a8e405a2982683aa643a1da8f` | `sha256:1366acf086c7a89be51e17b49b9e262212ef956dc3c5b948faf15d73dabf5d6e` | `restarting` | `unhealthy` | `30` |
| `/paperless-mongo-1` | `5a24e6c7ca7b675799df31f7ea587f1610a8d945339715cb71b23aabcfe56423` | `sha256:41e8195b2791692695e1dc9bd21cd51d0a3af05fff8ace9304a5c1acf94f1ae1` | `running` | `healthy` | `0` |
| `/paperless-minio-1` | `199c4da4cb33a3bd09d60d08a01b734d551fd7790698d0e5c7fbc68919ce126f` | `sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4` | `running` | `healthy` | `0` |
