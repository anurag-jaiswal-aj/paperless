# M60.6.8 — Minimal Dockerfile Correction

## File Requiring Modification
- `server/Dockerfile` (only)

## Minimal Change
Add after `COPY --from=builder --chown=node:node /app/src ./src` (line 11):

```dockerfile
COPY --from=builder --chown=node:node /app/migrations ./migrations
COPY --from=builder --chown=node:node /app/scripts ./scripts
```

## Safety Guarantees
- Copies only `migrations` and `scripts` from `builder` (which already excludes devDependencies via `npm ci --omit=dev`).
- Preserves `USER node` (`1000:1000`) ownership via `--chown=node:node`.
- Does not expose secrets, disable schema compatibility enforcement, or alter migration behavior.
