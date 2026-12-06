# 09 — Adversarial Test Catalog

7 adversarial test groups in `server/src/services/validateStorageJournalProductionEvidence.test.js`:
1. Valid complete evidence (`READY_FOR_SEPARATE_AUTHORIZATION`)
2. F-01: Absent/false/string/numeric collection existence
3. F-02: False/missing/non-boolean `envFlagsConfirmed`
4. F-03: Zero/negative/fractional/string `replicaSet.memberCount`
5. F-04: `K.14.1.7+` version parser, `< K.14.1.7` worker, duplicate `instanceId`
6. F-05: `UNVERIFIED`, `PENDING`, `UNKNOWN`, `''` sentinel rejection
7. Stale lease, unredacted URI, and bad CLI flags
