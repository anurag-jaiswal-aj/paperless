# Phase 2D.1K.14.1.7.6.2: Deliverable 10 — StorageJournal Unresolved Operation Matrix

## 1. Complete StorageJournal State Taxonomy

`StorageJournal` tracks every storage mutation across a deterministic 9-state finite state machine:

| State | Category | In-Flight Remote PUT Possible? | Orphan Deletion Allowed? | TTL Deletion Active? | Quarantine Protection |
|:---|:---:|:---:|:---:|:---:|:---:|
| `PENDING` | Active | Yes (Pending intent) | **Blocked** (Tier 1 check) | `vacuumAt: null` (Protected) | None |
| `CREATED` | Active | Yes (Pending intent) | **Blocked** (Tier 1 check) | `vacuumAt: null` (Protected) | None |
| `DISPATCHED` | Active | **Yes (Active S3 upload)** | **Blocked** (Tier 1 check) | `vacuumAt: null` (Protected) | None |
| `RECONCILING` | Active | Yes (Reconciler probing) | **Blocked** (Tier 1 check) | `vacuumAt: null` (Protected) | Monotonic claim lock |
| `AMBIGUOUS` | Ambiguous | **Yes (Delayed S3 buffer flush)** | **Blocked** (Tiers 0 & 3) | `vacuumAt: null` (Protected) | **`quarantinedUntil` (40s)** |
| `CONFIRMED` | Active (Pre-commit) | No (Remote write complete) | **Blocked** (Tier 1 check) | `vacuumAt: null` (Protected) | None |
| `COMMITTED` | Terminal | No (Committed attachment) | **Blocked** (Tier 1 & 2) | `vacuumAt: null` (Permanent) | Immune |
| `COMPENSATED`| Terminal | No (Compensated/Purged) | Safe (Purged) | `vacuumAt: Date` (24h) | Terminal |
| `ABANDONED` | Terminal | No (Preserved collision) | **Blocked** (Preserved) | `vacuumAt: Date` (24h) | Preserved |

## 2. Invariant Analysis

1. **Active and Ambiguous States Never Expire via TTL**: `vacuumAt` is strictly `null` for `PENDING`, `CREATED`, `DISPATCHED`, `CONFIRMED`, `RECONCILING`, and `AMBIGUOUS`.
2. **Orphan Deletion Blockade**: `PrefixSweepService` evaluates every S3 key against a 5-tier qualification ladder. Tier 1 performs a primary/majority query against `StorageJournal`: if any record exists in a non-terminal state, deletion is **immediately blocked**.
3. **Quarantine Shield**: `AMBIGUOUS` records are additionally shielded by Tier 0 (the 60-second in-flight age barrier) and Tier 3 (the active `SubmissionReservation`).
