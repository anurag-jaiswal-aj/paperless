# M7.1 — Timezone Contract Decision

**Selected:** **Option A — UTC calendar-day semantics** for date-only `YYYY-MM-DD` inputs, with explicit `(UTC)` labeling in the UI and full ISO-8601 offset support in the API.

**Rationale:** Deterministic across users, browsers, and self-hosted servers without adding timezone dependencies.
