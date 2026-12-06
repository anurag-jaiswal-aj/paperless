# M60.7.1-STAGING-RECOVERY — Database Integrity Verification Plan

After authorization and `docker start paperless-mongo-1`, verify read-only:
- `users: 1`, `forms: 1`, `questions: 3`, `responses: 1`
- `schema_migrations: 0`, `schema_migration_locks: 0`, `schema_migration_checkpoints: 0`
