# M61.4 — Dependency Audit CI Hardening

- **Updated `.github/workflows/dependency-audit.yml`:**
  - Added 4-root `strategy.matrix` (`root`, `client`, `server`, `backup`) with `fail-fast: false`.
  - Each matrix entry specifies `working-directory: ${{ matrix.dir }}` and `cache-dependency-path: ${{ matrix.lockfile }}` with `npm audit --audit-level=high`.
  - Scoped `permissions: contents: read` and `persist-credentials: false`.
- **Updated `.env.example`:** Documented `WEBHOOK_ENCRYPTION_KEY=` (>=32 chars, required when webhooks are used).
