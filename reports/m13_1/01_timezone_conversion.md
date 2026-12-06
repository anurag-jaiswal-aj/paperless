# 01. Timezone Conversion

Added `toLocalDateTimeInputValue` and `fromLocalDateTimeInputValue` in `client/src/pages/FormBuilder.jsx`:
- Load: converts stored ISO instant to browser-local `YYYY-MM-DDTHH:mm` using `getFullYear()`, `getMonth()`, `getDate()`, `getHours()`, `getMinutes()`.
- Save: parses `datetime-local` in browser-local time and converts to UTC ISO string via `new Date(value).toISOString()`.
- Empty/invalid values safely return `''` (load) or `null` (save).
- Verified with round-trip unit test in `FormBuilder.test.jsx`.
