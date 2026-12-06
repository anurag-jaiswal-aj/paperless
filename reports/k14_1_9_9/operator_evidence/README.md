# Operator Evidence Intake (K.14.1.9.9)

**Status:** `AWAITING OPERATOR EVIDENCE`

1. Follow `reports/k14_1_9_7/operator_evidence/operator_collection_guide.md` using a dedicated read-only MongoDB principal (`storageJournalPreflightReadOnly` or DBA-approved equivalent).
2. Redact all sensitive values per `reports/k14_1_9_7/operator_evidence/redaction_guide.md`.
3. Save the sanitized JSON output to `reports/k14_1_9_9/operator_evidence/production_evidence.json`.
4. Validate locally with:
   ```bash
   node scripts/validateStorageJournalProductionEvidence.js --evidence reports/k14_1_9_9/operator_evidence/production_evidence.json --json
   ```
