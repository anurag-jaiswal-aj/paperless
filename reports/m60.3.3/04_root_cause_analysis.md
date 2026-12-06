# M60.3.3 — Root-Cause Analysis

## Exact Failure Point
`lsof -nP -iTCP:5000 -sTCP:LISTEN` (exit `0`) proved:
- `ControlCe` (macOS ControlCenter / AirPlay Receiver, PID `456`) is listening on `*:5000` (both IPv4 and IPv6 `[::]:5000`).
- `com.docke` (Docker Desktop, PID `4750`) is listening on `127.0.0.1:5000` (IPv4 only).
- When `curl` requested `http://localhost:5000/api/health/ready`, `localhost` resolved to `::1` (IPv6) first on macOS, hitting **macOS ControlCenter** on `[::]:5000`, which returned **HTTP 403 Forbidden** before the request ever reached `paperless-client-1` or `paperless-server`.

## Candidate Classification
1. Incorrect secret variable name / Compose interpolation: **RULED OUT** (`staging_matches_server: True`, `staging_matches_client: True`).
2. Backend container received different/empty secret: **RULED OUT**.
3. `curl --config -` syntax invalid: **RULED OUT**.
4. Frontend proxy strips/modifies header: **RULED OUT** (`client/nginx.conf:63` injects it, and `ingressGate` bypasses `/api/health/ready`).
5. Backend middleware reads different header/env: **RULED OUT**.
6. Middleware initialization timing: **RULED OUT**.
7. **macOS ControlCenter (`*:5000`) intercepting `localhost:5000` (`::1`)**: **CONFIRMED** (`lsof -nP -iTCP:5000 -sTCP:LISTEN`).
