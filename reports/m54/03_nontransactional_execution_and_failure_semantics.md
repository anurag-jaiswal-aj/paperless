# M54 — Non-Transactional Execution & Failure Semantics

- Non-transactional index migrations persist `status: 'running'` before executing `up()`, mark `applied` only after all indexes succeed, and mark `failed` on any error without claiming atomic rollback of prior `createIndex` calls.
- Interrupted or failed runs block subsequent migrations (`MIGRATION_RUNNING_OR_INTERRUPTED`) until manual operator inspection.
