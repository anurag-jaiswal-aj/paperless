# M60.6.8 — Diagnostic Closeout

**Status: PASS** (Read-only diagnostic complete; Agent D returned PASS)

- **Root Cause**: `server/Dockerfile` runtime stage omits `/app/migrations` (and `/app/scripts`), causing `paperless-server` to fail at startup with `ENOENT: no such file or directory, scandir '/app/migrations'`.
- **Minimal Remediation**: Add `COPY --from=builder --chown=node:node /app/migrations ./migrations` and `COPY --from=builder --chown=node:node /app/scripts ./scripts` to `server/Dockerfile`.
- **Next Gate**: M60.6.7 remains blocked until `server/Dockerfile` is updated, validated offline, and `paperless-server` is rebuilt/recreated with `--no-deps`. Gate 4 remains OPEN.
