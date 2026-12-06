# M60.3.3 — Backend Ingress Trace (Agent A)

- **Route & Middleware Ordering (`server/src/server.js`)**: `createIngressGate()` is registered at line 184; `app.get(['/health/ready', '/ready', '/api/health/ready', '/api/ready'], readinessHandler)` is at line 361.
- **Health-Check Bypass (`server/src/middleware/ingressGate.js:20-24, 68-70`)**: `isHealthCheckPath('/api/health/ready')` returns `true`, so `createIngressGate()` immediately calls `next()` without checking `x-paperless-ingress-secret`.
- **Other `/api/*` Routes**: Protected by `verifyIngressSecret` (`crypto.timingSafeEqual`) against `process.env.PAPERLESS_INGRESS_SECRET` when `NODE_ENV` is `production` or `staging`.
