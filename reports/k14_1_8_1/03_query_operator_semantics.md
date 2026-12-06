# Query Operator Semantics

- `{ vacuumAt: { $ne: null } }`: Matches Date, String, Number, Boolean, Object, `[]`, `[Date]`, `['str']`. Excludes `null` and missing fields.
- `{ vacuumAt: { $type: 'date' } }`: Matches **only** BSON `Date` and `[Date]`. Excludes `null`, missing fields, String, Number, Boolean, Object, `[]`, and `['str']`.
- `{ vacuumAt: { $exists: true } }`: Matches `null` and all non-missing values.
- `{ vacuumAt: { $exists: false } }`: Matches missing fields only.
