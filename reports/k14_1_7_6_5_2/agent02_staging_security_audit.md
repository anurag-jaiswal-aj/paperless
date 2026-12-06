# Agent B — Staging Security Alignment Audit

**Agent ID:** `3c170be3-f306-45e5-a997-cd8a51a5ae23`
**Mode:** Strictly Read-Only Inspection

Verified primary `services.server` security settings (`docker-compose.yml:111-126`):
- `user: "1000:1000"`, `read_only: true`, `/tmp:mode=1777,size=768M`, `security_opt: [no-new-privileges:true]`, `cap_drop: [ALL]`.
- `server/Dockerfile:12` sets `USER node` (1000:1000), `PORT=5000`, zero Linux capabilities required.
- Safe to mirror `user`, `security_opt`, and `cap_drop` into `docker-compose.staging.yml`.
