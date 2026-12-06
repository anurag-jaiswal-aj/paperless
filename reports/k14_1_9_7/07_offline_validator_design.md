# 07 — Offline Validator Design

**Phase:** K.14.1.9.7  
Implemented in `scripts/validateStorageJournalProductionEvidence.js`. Zero DB/network/env-secret access. Separates `structuralValid`, `internallyConsistent`, `provenanceVerified`, and `operationallyReady` with distinct exit codes (`0`, `1`, `2`, `3`).
