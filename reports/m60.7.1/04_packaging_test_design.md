# M60.7.1 — Packaging Test Design

- Extended `4b. Server Dockerfile Packaging Verification (server/Dockerfile)` in `server/src/config/dockerNetworkConnectivity.test.js` to assert `COPY --from=builder --chown=node:node /app/scripts ./scripts` in the final runtime stage.
