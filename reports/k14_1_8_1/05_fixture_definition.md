# Fixture Definition

19 synthetic documents (`F01`–`F19`) inserted directly into disposable MongoDB 8.2.6 collections (bypassing Mongoose casting so malformed BSON types `F06`–`F12` could be tested):
- `F01`–`F03`: `COMMITTED` + expired/future/current `Date`
- `F04`, `F05`, `F18`, `F19`: `COMMITTED` + `null` / missing
- `F06`–`F10`, `F12`: `COMMITTED` + String, Number, Boolean, Object, `[]`, `['not-a-date']`
- `F11`: `COMMITTED` + `[expiredDate]`
- `F13`–`F17`: `COMPENSATED`, `ABANDONED`, `AMBIGUOUS`, `DISPATCHED`, `CONFIRMED` + `expiredDate`
