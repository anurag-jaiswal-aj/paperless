# 02 — Migration Necessity and Recommendation (K.14.1.9.13)

- **Necessity:**
  - **Fresh / Local-only / Not yet deployed:** **Not needed** (new `COMMITTED` records already use `vacuumAt: null`).
  - **Existing live deployment with pre-K.14.1.7 data:** **Required** before `TTLMonitor` deletes historical `COMMITTED` records.
- **Recommended Next Step:** Confirm whether you have a live production database running today. If **no**, leave the migration on hold/deferred; if **yes**, let Antigravity know how it is hosted (e.g., local Docker or cloud) so we can collect `production_evidence.json` safely.
