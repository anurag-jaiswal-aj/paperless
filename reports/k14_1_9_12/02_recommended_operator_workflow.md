# 02 — Recommended Operator Workflow (K.14.1.9.12)

## Simplest Safe Workflow (Minimum Manual Work)

1. **One-Time Setup (You / Your Infra Contact):**
   - Ask your DBA/infra contact for a **read-only** MongoDB user (`storageJournalPreflightReadOnly`) and a sanitized export of `rs.status()`, `getParameter`, deployed app/worker versions (`K.14.1.7+`), and the latest backup/restore verification ticket.
2. **Automated Collection & Assembly (Antigravity):**
   - Once you have those sanitized outputs (or authorize a read-only `MONGO_URI` in your local shell), Antigravity can assemble `reports/k14_1_9_9/operator_evidence/production_evidence.json` and run `scripts/validateStorageJournalProductionEvidence.js` automatically.
3. **Next Step:**
   - Do **not** share passwords or connection strings in chat. Simply provide the sanitized JSON/outputs when ready.
