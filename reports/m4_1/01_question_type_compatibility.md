# 01 — Question Type Compatibility (M4.1)

- `number`: numeric `min`/`max`, `0` allowed, non-numeric rejected.
- `short_text`, `long_text`: `minLength`/`maxLength`/`pattern`, whitespace-only rejected when `required`.
- `email`: exact backend email regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`.
- `file` / `file_upload`: both normalized for 5MB limit and `<input type="file">`.
- `rating`, `date`, `single_choice`, `multiple_choice`, `checkbox`, `dropdown`: unaffected by text/numeric rules.
