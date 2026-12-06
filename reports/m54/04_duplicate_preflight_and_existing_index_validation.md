# M54 — Duplicate Preflight & Existing Index Validation

- **Duplicate-Data Preflight:** Before creating any `unique: true` index, `ensureCollectionIndex` runs an aggregation pipeline (respecting `partialFilterExpression` and `sparse`) and fails closed without modifying or deleting duplicate documents.
- **Existing Index Validation:** Identical existing indexes (matching keys and options) are satisfied idempotently (`already_exists`); conflicting same-name indexes fail closed without dropping/replacing.
