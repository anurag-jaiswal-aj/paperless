# 13 — Dry-Run Authorization Recommendation

**Phase:** K.14.1.9.6

---

- **Decision:** `BLOCKED BY MISSING EVIDENCE`
- **Proposed Command (PROPOSED ONLY — NOT EXECUTED — REQUIRES SEPARATE USER AUTHORIZATION):**
  ```bash
  MONGO_URI="<redacted-target-mongo-uri-with-db>" node scripts/migrateHistoricalStorageJournalRetention.js --dry-run
  ```
- **Blocker:** Must first complete the read-only preflight with an approved read-only operational identity.
