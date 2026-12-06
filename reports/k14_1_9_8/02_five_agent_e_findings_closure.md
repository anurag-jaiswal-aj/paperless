# 02 — Five Agent E Findings Closure

| Finding | Required Closure | Source Change | Test Coverage | Status |
|---|---|---|---|---|
| **F-01** | Required collection existence enforced | `evidence.collections[col].exists !== true` | `F-01` test (false, `'true'`, `1`, `null`, missing) | **CLOSED** |
| **F-02** | Environment confirmation enforced | `de.envFlagsConfirmed !== true`, `runningReplicas === desiredReplicas` | `F-02` test (false, `'true'`, `1`, `null`, missing) | **CLOSED** |
| **F-03** | Positive & consistent replica-set member count | `rs.memberCount <= 0`, `rs.healthyMembers <= 0`, `healthyMembers > memberCount` | `F-03` test (`0`, `-1`, `2.5`, `'3'`) | **CLOSED** |
| **F-04** | `K.14.1.7+` compatibility across all instances | `parseReleaseVersion`, `isVersionAtLeast`, duplicate `instanceId` check | `F-04` test (`K.14.1.7`, `K.14.1.9.4`, `K.14.1.6`, `UNVERIFIED`, duplicate) | **CLOSED** |
| **F-05** | Unverified/unresolved sentinel values rejected | `SENTINEL_VALUES` + `isVerifiedNonEmptyString` across all critical fields | `F-05` test (`UNVERIFIED`, `PENDING`, `UNKNOWN`, `''`) | **CLOSED** |
