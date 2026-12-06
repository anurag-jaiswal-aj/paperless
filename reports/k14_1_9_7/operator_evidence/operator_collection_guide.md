# Operator Collection Guide (K.14.1.9.7)

1. Use only an approved **read-only** MongoDB principal (`storageJournalPreflightReadOnly` or DBA-approved equivalent).
2. Run the read-only `mongosh` commands from `reports/k14_1_9_7/03_operator_mongodb_command_reference.md`.
3. Populate a copy of `evidence.template.json` with the sanitized outputs, deployment inventory (`K.14.1.7+`), and backup/restore verification metadata.
4. Apply `redaction_guide.md` before saving or sharing the JSON file.
5. Validate locally using `offline_validation_guide.md`.
