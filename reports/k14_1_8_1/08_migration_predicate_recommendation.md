# Migration Predicate Recommendation

```javascript
// Filter:
{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }

// Update:
{ $set: { vacuumAt: null } }
```
- **Why Safe:** Covers 100% of TTL-eligible `COMMITTED` records (`Date` and `[Date]`), excludes `null`, missing, malformed non-Date values, and all non-`COMMITTED` states.
