# M6.1 — Numeric Validation Security

- **Server (`responseController.js`):** Accepts finite `number` or non-empty numeric `string` (`0`, `-0`, negative, decimal, exponential). Rejects `NaN`, `Infinity`, `-Infinity`, whitespace-only strings, booleans, arrays, and objects with HTTP `400`. `min`/`max` use `typeof === 'number' && Number.isFinite(...)` so `0` is never treated as absent.
- **Client (`PublicForm.jsx`):** Now matches server semantics by rejecting non-number/non-string values (e.g. booleans, arrays) before `Number(value)` coercion and guarding `Number.isFinite` on `rules.min`/`rules.max`.
