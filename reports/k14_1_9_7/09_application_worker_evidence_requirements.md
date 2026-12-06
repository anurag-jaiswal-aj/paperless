# 09 — Application and Worker Evidence Requirements

**Phase:** K.14.1.9.7  
All `server` and worker instances (`api-server`, `storage-journal-writer`, `reconciliation-worker`, `prefix-sweep-worker`) must report `instanceId`, `role`, `version` (`>= K.14.1.7`), `commitSha`, `runningState: 'running'`, `observedAt`, and `rolloutState: 'complete'`.
