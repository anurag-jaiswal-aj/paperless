# Agent A Report — MongoDB Query Semantics

**Agent ID:** `43f8d54a-970b-432e-91a9-208ec2352c17`
**Mode:** Strictly Read-Only Inspection

- `{ vacuumAt: { $ne: null } }` matches Valid Date, Strings, Numbers, Booleans, Objects, `[]`, and non-null arrays, but does **not** match `null` or missing fields.
- `{ vacuumAt: { $type: 'date' } }` matches **only** BSON `Date` (and arrays containing at least one BSON `Date`), aligning query membership with actual MongoDB TTL expiration eligibility.
