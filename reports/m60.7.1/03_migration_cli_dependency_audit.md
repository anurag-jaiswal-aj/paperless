# M60.7.1 — Migration CLI Dependency Audit

- `server/scripts/migrate.js` imports from `../src/migrations/...` (sibling of `scripts/` under `/app`), which are already packaged in `/app/src` and `/app/migrations`.
