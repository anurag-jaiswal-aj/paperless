# 01 — Migration Applicability (K.14.1.9.14)

- **Source-Code Guarantee:** Newly created `COMMITTED` records in `StorageJournal.commitInTransaction` (`server/src/models/storageJournal.js`) already set `vacuumAt: null`.
- **When Migration Is Required:** Only for an existing live production database containing historical pre-K.14.1.7 `COMMITTED` records with a `Date`-valued `vacuumAt`.
- **Current Applicability:** **Not applicable right now.** No Paperless `server` or `mongo` container is running, and no production deployment is established.
