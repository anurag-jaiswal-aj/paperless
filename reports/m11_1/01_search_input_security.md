# 01. Search Input Security

- **String-only contract:** Non-string values (arrays, objects, numbers, booleans) are rejected with HTTP 400.
- **Literal escaping:** `escapeRegex` escapes all 14 RegExp metacharacters (`.*+?^${}()|[]\`).
- **Length bound:** `MAX_SEARCH_LENGTH = 200` characters after trimming.
- **Null-byte rejection:** `search.includes('\0')` is rejected fail-closed with HTTP 400.
