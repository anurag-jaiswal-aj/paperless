# M60.3 — Service Readiness Evidence

## Compose Service States (`docker compose --env-file .env.staging ps -a`, exit `0`)
- `paperless-mongo-1`: `Up 33 seconds (healthy)`
- `paperless-minio-1`: `Up 33 seconds (healthy)`
- `paperless-minio-init-1`: `Exited (0) 28 seconds ago` (expected one-shot init)
- `paperless-server`: `Up 22 seconds (healthy)`
- `paperless-client-1`: `Up 16 seconds (healthy)` (`127.0.0.1:5000->80/tcp`)
- `paperless-backup-1`: `Up 16 seconds`

## Readiness Endpoint Checks
- `curl -fsS -o /dev/null -w '%{http_code}' http://localhost:8080/api/health/ready`: exit `7`, HTTP `000` (`client` is bound to port `5000` per `.env.staging`, not `8080`).
- `curl -fsS -o /dev/null -w '%{http_code}' http://localhost:5000/api/health/ready`: exit `22`, HTTP `403` (`ingressGate` rejects unauthenticated host requests without `X-Paperless-Ingress-Secret`, while `paperless-server` internal healthcheck is `healthy`).
