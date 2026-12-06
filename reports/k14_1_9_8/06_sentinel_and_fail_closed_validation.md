# 06 — Sentinel and Fail-Closed Validation

`SENTINEL_VALUES` (`UNVERIFIED`, `PENDING`, `PENDING_UTC_ISO`, `UNKNOWN`, `NOT_COLLECTED`, `NOT_CHECKED`, `FAILED`) and empty strings are rejected across `deploymentIdentity`, `mongodbVersion`, `transactionSettings`, `replicaSet.setName`, `deploymentEvidence.instances`, and `backupEvidence.recoveryOwner`.
