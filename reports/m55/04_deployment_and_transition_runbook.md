# M55 Deployment & Transition Runbook

## Fresh Installation (`managed` mode)
1. Provision MongoDB and configure `MONGO_URI`.
2. Run `npm run migrate:up` before starting the server to apply `000001_baseline_indexes` and record `schema_migrations`.
3. Start the server with `INDEX_MANAGEMENT_MODE=managed`.

## Existing Installation (`legacy` -> `managed`)
1. Run `npm run migrate:up` against the existing database (inspects existing indexes, checks for duplicate data on unique indexes, and records `000001_baseline_indexes` in `schema_migrations`).
2. Set `INDEX_MANAGEMENT_MODE=managed` and restart the server.
3. If `000001_baseline_indexes` has not been applied, startup fails closed with `MIGRATION_REQUIRED`.
