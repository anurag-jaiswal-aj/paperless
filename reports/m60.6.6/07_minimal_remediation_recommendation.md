# M60.6.6 — Minimal Remediation Recommendation (Not Implemented)

- **Smallest Safe Fix**: Rebuild and recreate **only** `server` (`docker compose --env-file .env.staging up -d --build server`) under a separate explicit authorization, so `paperless-server` runs the current workspace code with `/api/admin/quiescence` mounted.
- **No source edits required**.
- **Required Tests**: Verify `http://127.0.0.1:5000/api/health/ready` returns `200`, then re-run Gate 4 coordinated backup once.
