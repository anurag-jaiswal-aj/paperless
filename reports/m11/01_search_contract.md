# 01. Search Contract

## 1. API Parameter Contract (`search`)
- **Parameter:** Optional `search` query parameter on:
  - `GET /api/responses/:formId`
  - `GET /api/responses/:formId/analytics`
  - `GET /api/responses/:formId/export`
- **Type:** String only. Arrays, objects, numbers, and booleans fail closed with HTTP 400 (`Invalid search parameter: must be a string`).
- **Whitespace & Empty Policy:** Leading and trailing whitespace is trimmed. Missing, null, or empty/whitespace-only strings are treated as unfiltered (`{ filter: null }`).
- **Length Limit:** `MAX_SEARCH_LENGTH = 200` characters (after trimming). Exceeding 200 characters returns HTTP 400.
- **Matching Semantics:** Literal substring match (all RegExp metacharacters escaped via `escapeRegex`), case-insensitive (`$options: 'i'`) against `answers.value`.
