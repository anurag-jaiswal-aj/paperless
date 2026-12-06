# 01 — Self-Hosted Operations Assessment (K.14.1.9.13)

- **Is an external DBA required?** **No**, if you are self-hosting via Docker Compose (`docker-compose.yml` / `docker-compose.staging.yml`).
- **Feasibility of a Beginner-Friendly Workflow:** Technically feasible with the existing architecture (`scripts/validateStorageJournalProductionEvidence.js` + `scripts/migrateHistoricalStorageJournalRetention.js`). A future read-only helper could inspect the `mongo` container, generate `production_evidence.json`, and run the offline validator without exposing credentials.
