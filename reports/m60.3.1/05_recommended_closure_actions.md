# M60.3.1 — Recommended Closure Actions (Not Executed)

- **Smallest safe follow-up to close Gate 2**: Run an authenticated host-side readiness check against `http://localhost:5000/api/health/ready` passing `X-Paperless-Ingress-Secret` via `curl -K -` (stdin) without logging the secret, or accept `paperless-server`'s internal `healthy` status.
- Do not proceed to Gate 3 without separate explicit authorization.
