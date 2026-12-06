# M55.1 Documentation Coverage Audit (Agent B)

## Files Inspected
- `docs/operations/self-hosting-runbook.md`
- `server/migrations/README.md`
- `package.json`, `server/package.json`

## Findings
- **Confirmed gap 1**: `docs/operations/self-hosting-runbook.md` lacked M55 managed-index transition documentation (`INDEX_MANAGEMENT_MODE`, `SCHEMA_COMPATIBILITY_MODE`, existing-install and fresh-install workflows, and read-only/no-auto-migration invariants). Closed by adding Section 11.
- **Confirmed gap 2**: `server/migrations/README.md` referenced `npm run migrate:up` on lines 54 and 58, which does not exist in `package.json` or `server/package.json`. Corrected to `node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate`.
- **Note**: `server/README.md` does not exist in the repository.
