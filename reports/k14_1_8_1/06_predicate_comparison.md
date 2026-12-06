# Predicate Comparison

| Predicate | Matched Count | Matched IDs | Unintended Matches |
|---|---:|---|---|
| `P1: { status: 'COMMITTED', vacuumAt: { $ne: null } }` | 10 | `F01, F02, F03, F06, F07, F08, F09, F10, F11, F12` | 6 malformed non-Dates (`F06`–`F10`, `F12`) |
| `P2: { status: 'COMMITTED', vacuumAt: { $type: 'date' } }` | 4 | `F01, F02, F03, F11` | **0** |
| `P3: { status: 'COMMITTED', vacuumAt: { $type: 'date', $ne: null } }` | 4 | `F01, F02, F03, F11` | **0** |
| `P4: { status: 'COMMITTED', vacuumAt: { $exists: true, $ne: null } }` | 10 | `F01, F02, F03, F06, F07, F08, F09, F10, F11, F12` | 6 malformed non-Dates |
