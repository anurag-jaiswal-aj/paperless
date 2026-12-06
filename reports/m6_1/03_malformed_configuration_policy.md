# M6.1 — Malformed Configuration Policy

- **Question Creation/Update (`formController.js`):**
  - `addQuestion` rejects non-object/array `validation` with `400`.
  - `updateQuestion` validates `validation` is a plain object, `min`/`max` are finite numbers with `min <= max`, `minLength`/`maxLength` are non-negative integers with `minLength <= maxLength`, and `pattern` is a valid, bounded, safe regex.
- **Submission (`responseController.js`):** Fails closed with HTTP `400` on malformed or unsafe stored `pattern` instead of silently skipping validation.
