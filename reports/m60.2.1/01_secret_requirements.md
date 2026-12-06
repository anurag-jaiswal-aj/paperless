# M60.2.1 — `PAPERLESS_INGRESS_SECRET` Requirements

- **Required Services (`docker-compose.yml`)**: `server` (line 139), `client` (line 179), and `backup` (line 222) all use `${PAPERLESS_INGRESS_SECRET:?PAPERLESS_INGRESS_SECRET must be set}`.
- **Usage (`server/src/middleware/ingressGate.js`)**: Compares `X-Paperless-Ingress-Secret` header against `process.env.PAPERLESS_INGRESS_SECRET`.
- **Format**: A 64-character lowercase hex string (`openssl rand -hex 32`) is cryptographically secure (256-bit entropy) and contains no `$`, quotes, or whitespace that could trigger Compose interpolation issues.
- **Current State**: `grep -rn "^PAPERLESS_INGRESS_SECRET=" .env.staging | wc -l` returned `0`.
