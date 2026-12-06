# M60.6.9 — Implementation

## Exact Files Modified
1. `server/Dockerfile`
2. `server/src/config/dockerNetworkConnectivity.test.js`

## Exact Dockerfile Correction
Added `COPY --from=builder --chown=node:node /app/migrations ./migrations` immediately after `COPY --from=builder --chown=node:node /app/src ./src` in `server/Dockerfile` (line 12).
