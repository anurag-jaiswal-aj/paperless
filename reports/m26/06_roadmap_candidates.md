# M26 Roadmap Candidates

| Rank | Candidate Milestone | Problem Solved | Complexity | Risk |
|---|---|---|---|---|
| **1** | **M27 — Self-Hosting Backup/Restore Tooling, Secret Hardening & Operator Runbooks** | Replaces `backup` stub or documents/implements coordinated quiescence + `mongodump`/MinIO backup/restore runbook, removes weak `.env.example`/`docker-compose.yml` secret defaults, adds Docker Compose quickstart & upgrade/rollback docs. | Medium | Low |
| **2** | **M28 — Backend Email Drain Tracking & Rate-Limit Standardization** | Tracks `setImmediate` email in `submitResponse` with `trackMutationOperation`, sanitizes email `subject`, standardizes `429` JSON shapes. | Low | Low |
| **3** | **M29 — CI Supply-Chain & Formatting Hardening** | Adds `npm run format:check`, `npm audit`, and SHA-pinned GitHub Actions. | Low | Low |
