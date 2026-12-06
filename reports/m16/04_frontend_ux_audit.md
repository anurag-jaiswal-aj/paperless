# 04 — Frontend UX Audit

## Verified Facts
- `FormBuilder.jsx`, `PublicForm.jsx`, `Responses.jsx`, and `Dashboard.jsx` cover the full form lifecycle with optimistic updates, OCC, sequence-ref race protection, and `ConfirmDialog` confirmations.

## Confirmed Defects & Recommendations
1. **High**: Fix `PublicForm.jsx` `dropdown`/`date`/`file` `id`/`aria-invalid`/`aria-describedby` and route file-size errors to `fieldErrors`.
2. **High**: Pass `appliedSearch` to AI endpoints in `Responses.jsx` and consider persisting AI results.
3. **Medium**: Add a row detail drawer in `Responses.jsx` Table View (currently capped at first 4 questions).
4. **Medium**: Align `Dashboard.jsx` `copyShareLink` with `FormBuilder`'s published-status guard and debounce `handleSearchChange`.
5. **Low**: Remove hardcoded `text-black` on `FormBuilder.jsx:1522`.
