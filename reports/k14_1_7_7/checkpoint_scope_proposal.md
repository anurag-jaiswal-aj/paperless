# Checkpoint Scope Proposal

## A. Intended Inclusion
- **Production Source (21):** 18 modified tracked files (`docker-compose.yml`, `docker-compose.staging.yml`, 16 `server/src/` modules) + 3 untracked (`causalBarrierService.js`, `uploadAdmissionService.js`, `recoveryVerifier.js`).
- **Tests (17):** 7 modified tracked test files + 10 untracked test files (`uploadToctouAndProvenance.test.js`, `uploadAdmissionService.test.js`, `recoveryVerifier.test.js`, 7 `server/src/tests/causalFence/*.test.js`).
- **Documentation (1):** `docs/deployment/resource-requirements.md`.
- **Phase Evidence & Reports:** `reports/`.

## B. Exclusions
- `PROJECT_CONTEXT_HANDOVER.md` (Protected untracked handover file, SHA-256 `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`).

## C. Scope Integrity
- **Proposed Files:** 39 source/test/doc files + `reports/` (`+1,917 / -593` on tracked files).
- **Excluded Files:** 1 (`PROJECT_CONTEXT_HANDOVER.md`).
- **Staged Changes:** 0.

## D. Suggested Commit Message
`feat(storage): complete fenced recovery, bounded streaming, and hardened upload admission`

## E. Push Recommendation
Do not push without explicit user authorization.
