# M60.3.1 — Readiness Endpoint Diagnosis

- **Owner**: `server/src/server.js:361` (`app.get(['/health/ready', '/ready', '/api/health/ready', '/api/ready'], readinessHandler)`).
- **Internal Docker Healthcheck**: `docker-compose.yml:122` checks `http://127.0.0.1:5000/api/health/ready` inside `paperless-server` (currently `healthy`).
- **External Port & `ingressGate`**: `paperless-client-1` is bound to `127.0.0.1:5000->80/tcp` (per `.env.staging` `PORT=5000`, not `8080`). Because `PAPERLESS_INGRESS_SECRET` is configured, `ingressGate` (`server/src/middleware/ingressGate.js`) returns HTTP `403` for unauthenticated host requests lacking `X-Paperless-Ingress-Secret`.
- **Safe Future Verification**: Use `docker inspect --format '{{.State.Health.Status}}' paperless-server` or pass `X-Paperless-Ingress-Secret` via `curl -K -` from stdin (never in CLI args/logs).
