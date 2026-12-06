# M60.9.0 — Application Behavior Verification

- `GET /api/health` → `200` (`status: live`)
- `GET /api/health/ready` → `200` (`status: ready`, `database: connected`, `storage: connected`)
- `GET /api/forms` (unauthenticated) → `403` (enforces auth/ingress)
- `GET /api/auth/me` (unauthenticated) → `403` (enforces auth/ingress)
