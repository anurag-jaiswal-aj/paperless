# M9 — Frontend Implementation

In `client/src/pages/Dashboard.jsx`:
- Added `duplicatingId` state and `handleDuplicate(formId)` calling `POST /api/forms/${formId}/duplicate`.
- Added per-card **Duplicate** button (`aria-label="Duplicate <title>"`, `disabled={duplicatingId === form._id}`), toast feedback, and `fetchForms()` refresh.
