# M23.1 Accessibility Coverage Audit

| Criterion | Status | Evidence |
|---|---|---|
| 1. Accessible grouping & naming (`single_choice`, `multiple_choice`, `rating`) | Covered | `PublicForm.test.jsx:677-683` |
| 2. Error association (`aria-invalid`, `aria-describedby`) & clearing | Covered | `PublicForm.test.jsx:686-710` |
| 3. First-invalid focus in question order (grouped + non-grouped) | Covered | `PublicForm.test.jsx:729-765` |
| 4. Disabled/hidden option handling where supported | N/A / Covered | Per-option `disabled`/`hidden` not supported; `visibilityRule` tested at `166-240` |
| 5. Radio keyboard & selection behavior | **Gap** | Click tested, keyboard interaction missing |
| 6. Independent checkbox selection | Covered | `PublicForm.test.jsx:103-109, 702-703` |
| 7. Rating keyboard interaction & submitted value | **Gap** | Numeric value tested, keyboard activation & `aria-pressed` update missing |
| 8. Unchanged submission payloads | Covered | `PublicForm.test.jsx:713-726` |
