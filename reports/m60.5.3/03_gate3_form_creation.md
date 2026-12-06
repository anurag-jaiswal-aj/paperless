# M60.5.3 — Gate 3 Form Creation

- `POST /api/forms` succeeded (`201`), creating form `_id: 6b103758104fe7f1d2d452da` (`ownerId: 6b103758104fe7f1d2d452d4`, `status: 'draft'`).
- Script exited with `IndexError: list index out of range` because `POST /api/forms` creates the form without inline `questions` (questions are added via `POST /api/forms/:id/questions`).
- Stopped without creating a second form.
