# M49.11 — Replication & Lock Integrity Verification

## 1. Synthetic Replication (`m49-9-rep-1796194073897`)

- **`BACKUP_COMPLETE.json`:** `backupId: m49-9-rep-1796194073897`, `manifestSha256: ab363e1fa10a45df365add0e9cd0e05a87bc2f79bd8ae8e710c5583086048f05`
- **`manifest.json` SHA-256:** `ab363e1fa10a45df365add0e9cd0e05a87bc2f79bd8ae8e710c5583086048f05` (**MATCH**)
- **Payload Hashes:**
  - `mongo/paperless/test.bson`: `45e29f3c3d72f5dfa5df94c504acf4f676dd0fa25452a4712da7df2dc8753b2d` (**MATCH**)
  - `objects/sample.txt`: `c83e0f49062f8f195bedfb4b94a10a0e3cc3ce09d2e119459b6768d04ab88d04` (**MATCH**)

## 2. Retained Lock Lifecycle

All 5 M49.10 locks (`m49-9-lock-1`, `m49-9-lock-2`, `m49-9-interrupted-1`, `m49-9-abandoned-1`, `m49-9-rep-1796194073897`) remain retained in `_locks/` as expected under `conditional-put-only`.
