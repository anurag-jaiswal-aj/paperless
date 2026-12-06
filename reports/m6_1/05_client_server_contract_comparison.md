# M6.1 — Client/Server Contract Comparison

| Rule | Client (`PublicForm.jsx`) | Server (`responseController.js`) |
| --- | --- | --- |
| Required | Empty `''`, `null`, `undefined`, `[]`, whitespace text | Same + rejects missing/empty |
| `min` / `max` | `number` only, finite `number`/`string`, `Number.isFinite` | Same, authoritative from DB |
| `minLength` / `maxLength` | `short_text`, `long_text`, `email` | Same, authoritative from DB |
| `pattern` | `short_text`, `long_text` | Same + length `<= 256` & ReDoS guard, fail-closed `400` |
| `email` | Regex format check | Same |
| `file` size | 5 MB client check | Multer + storage validation |
