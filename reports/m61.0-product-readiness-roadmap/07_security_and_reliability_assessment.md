# M61.0 — Security and Reliability Assessment

## 1. Security Architecture (Verified Controls)
- **Ingress & Proxy Trust (`server/src/server.js`, `ingressGate.js`):** `resolveTrustProxy` maps `'true'` to `1` hop and defaults to `['loopback']`. `createIngressGate` enforces constant-time `X-Paperless-Ingress-Secret` in `production`/`staging` and strips `x-forwarded-*` on untrusted requests.
- **Transport, CORS & CSRF (`server.js`, `csrfProtection.js`):** `helmet()`, origin-validated `cors()` with `credentials: true`, `express.json({ limit: '100kb' })`, and `csrfProtection` on mutating requests.
- **Auth & Session Revocation (`authMiddleware.js`, `authController.js`, `authRoutes.js`):** HttpOnly `token` cookie + `Bearer` fallback; session-bound JWTs verified against `req.user.refreshTokens` prefix; `authLimiter` (100/15m) and `passwordLimiter` (10/1h).
- **Upload Admission & DOCX Validation (`uploadAdmissionService.js`, `docxValidator.js`):** Bounded concurrency/queue with `UploadPermit` tokens; dependency-free ZIP Central Directory validation rejecting ZIP64, path traversal, and `PROHIBITED_EXTENSIONS`.
- **Route Protection:** Granular rate limiters (`formRoutes.js`, `responseRoutes.js`, `aiRoutes.js`), `withMutationScope(...)` quiescence gating, and `validateObjectId(...)`.

## 2. Reliability & Data Integrity
- **Transactions (`dbTransaction.js`):** Non-destructive quarantine on `UnknownTransactionCommitResult` and transient timeout/write-concern errors.
- **Storage & Reconciliation (`StorageService.js`, `storageReconciliationService.js`, `reconciliationScheduler.js`):** Write-ahead `StorageJournal`, constant-memory `HashingByteCounterTransform`, dual-HEAD stability probing, and CAS lease coordination via `AppWorker`.

## 3. Risks & Gaps
- **New M61 Attack Surfaces:**
  - *Custom Branding & Themes:* Must use safe token/CSS-variable theming (no raw HTML/CSS injection) to prevent XSS.
  - *Webhook Integrations:* Must enforce SSRF protection (block private/link-local/metadata IPs), HMAC-SHA256 signing, and bounded async retries so slow/failing targets never block form submissions.
- **CI Security Gap:** `dependency-audit.yml` only audits root `package.json`, skipping `client/`, `server/`, and `backup/`.
