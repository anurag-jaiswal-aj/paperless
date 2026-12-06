# Operator Evidence Package (K.14.1.9.7)

This directory contains the schema, template, collection guide, redaction guide, and offline validation guide for operator-controlled production evidence collection.

- `evidence.schema.json`: JSON Schema (Draft 2020-12) for sanitized production evidence.
- `evidence.template.json`: Empty template with explicit `PENDING` / `UNVERIFIED` placeholders (no fabricated production data).
- `operator_collection_guide.md`: Step-by-step read-only `mongosh` & deployment/backup collection procedure.
- `redaction_guide.md`: Mandatory redaction rules before sharing evidence.
- `offline_validation_guide.md`: How to run `scripts/validateStorageJournalProductionEvidence.js` locally.
