# 05. Security and Performance Review

## 1. Security Controls
- **NoSQL Injection:** `parseSearchParam` rejects non-string types (arrays from repeated query params, nested objects like `search[$regex]`) with HTTP 400.
- **ReDoS / Regex Injection:** All regex metacharacters are escaped via `escapeRegex`, and length is capped at 200 characters.
- **Authorization & Isolation:** `formId`, owner check (`403`), pending-response exclusion (`commitStatus: { $ne: 'pending' }`), and deletion-status guards (`409`) are enforced before query execution.
- **File & Metadata Exclusion:** MongoDB `$regex` on `answers.value` only matches string values and string-array elements, naturally ignoring file objects (`{ key, originalName }`), numbers, and internal fields.

## 2. Performance Considerations
- Every query is scoped by `formId` (and `createdAt` when date-filtered), leveraging the existing compound index `{ formId: 1, createdAt: -1, _id: -1 }` to bound the scan to a single form before regex evaluation.
- No speculative indexes were added.
