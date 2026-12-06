# M60.3.3 — Frontend/Proxy Trace (Agent B)

- **Port Mapping (`docker-compose.yml:188-191`)**: `client` binds `${HOST_BIND:-127.0.0.1}:${PORT:-8080}:80` (`127.0.0.1:5000->80/tcp` under `.env.staging`).
- **Nginx Proxy (`client/nginx.conf:56-73`, `client/Dockerfile:14-18`)**: `/api/` proxies to `http://server:5000/api/` and sets `proxy_set_header X-Paperless-Ingress-Secret "${PAPERLESS_INGRESS_SECRET}";` from container env.
- **Internal vs. Host Path**: `paperless-server` healthcheck hits `http://127.0.0.1:5000/api/health/ready` directly; host requests must hit `127.0.0.1:5000` (IPv4) to reach `paperless-client-1`.
