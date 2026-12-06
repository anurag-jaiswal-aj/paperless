# M60.4 — Gate 3 Authorization Package

- **Exact Operation Proposed**: Seed 1 synthetic user, 1 synthetic published form (with questions), and 1 synthetic response in the staging stack via `http://127.0.0.1:5000/api/...` using `X-Paperless-Ingress-Secret` (stdin/in-memory, never logged).
- **Resources Affected**: Staging `paperless-server` and staging `mongo` (`users`, `forms`, `questions`, `responses`).
- **Expected Outcome**: Non-destructive synthetic dataset ready for Gate 4 (Coordinated pre-migration backup).
- **Explicit Exclusions**: No migrations (`migrate.js`), no backups/restores, no MinIO/S3 writes/deletes, no container restarts, no `.env.staging` edits.
- **Required Approval Wording**: *"Authorize Gate 3: seed synthetic user, form, and response data in staging."*
- **Stop Conditions**: Any non-2xx API response, container unhealthy state, or unexpected error.
