# 00 — Validation Contract Comparison (M4.1)

| Rule | Supported Types | Client (`PublicForm.jsx`) | Backend (`submitResponse`) | Compatible? |
|---|---|---|---|---|
| `required` | All | Empty / whitespace-only on text -> error | Empty / whitespace-only on text -> 400 | **Yes** |
| `min` / `max` | `number` | `num < min` / `num > max` -> error | `Number.isFinite(Number(val))` (server ignores `min`/`max`) | **Yes** (client enforces exposed metadata) |
| `minLength` / `maxLength` | `short_text`, `long_text`, `email` | `str.length` bounds -> error | `1000` / `20000` hardcoded max | **Yes** |
| `pattern` | `short_text`, `long_text` | `new RegExp(pattern)` in `try/catch` | Ignored on server | **Yes** |
| `email` | `email` | `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` | `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` | **Yes (exact match)** |
| `file size` | `file`, `file_upload` | `5 * 1024 * 1024` (5MB) | Multer 5MB limit | **Yes** |
