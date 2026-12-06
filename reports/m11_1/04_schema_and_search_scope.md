# 04. Schema and Search Scope

- **Supported Types:** `short_text`, `long_text`, `email`, `single_choice`, `dropdown`, `date` (strings) and `multiple_choice`, `checkbox` (string arrays).
- **Excluded Types:** `file` (objects), `number` and `rating` (numbers), question labels (shared across all responses in a form), and internal metadata (`submittedBy`, `idempotencyKey`, etc.).
- **Duplicate Prevention:** Document-level query ensures a response with multiple matching answers is returned once.
- **Regression Coverage:** Added `M11.1` test in `responseController.test.js` verifying all supported and excluded types.
