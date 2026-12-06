# M60.7.2 — Migration CLI and Safety Audit

- `server/scripts/migrate.js` enforces `--target-db paperless_staging`, `--confirm-migrate=YES`, replica-set primary check, `schema_migration_locks` singleton lock, and SHA-256 checksum verification.
