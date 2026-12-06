# M60.6.6 — Root Cause Analysis

- **Category**: Missing server route in running container image (stale `paperless-server` image).
- **Confirmed Fact**: `backup.mjs` calls `POST http://server:5000/api/admin/quiescence/acquire`. Workspace `server/src/server.js:364` defines `/api/admin/quiescence`, **but** the running `paperless-server` container (`/app/src/server.js`) has **0** references to `quiescence`, so Express returned HTTP `404`.
