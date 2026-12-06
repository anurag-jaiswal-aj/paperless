# M6.1 — Remaining Limitations

- Synchronous JavaScript `RegExp` execution has no hard per-match timeout; ReDoS risk is mitigated by bounding `pattern` length (`<= 256`) and rejecting nested-quantifier constructs.
- Only `formController.test.js` and `responseController.test.js` were executed on the backend.
