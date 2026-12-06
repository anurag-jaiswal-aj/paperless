# M60.3.3 — Remediation Proposal (Not Implemented)

- **Smallest Safe Correction**: Use `http://127.0.0.1:5000/api/health/ready` (explicit IPv4 loopback matching Docker's `127.0.0.1:5000` bind) instead of `http://localhost:5000/api/health/ready`, OR change `PORT` in `.env.staging` from `5000` to a non-conflicting port (e.g. `8080`) in a separately authorized step.
- **No code or Compose changes required** for the `127.0.0.1:5000` verification.
- **Next Authorized Step**: Re-run the single readiness check against `http://127.0.0.1:5000/api/health/ready` to close Gate 2.
