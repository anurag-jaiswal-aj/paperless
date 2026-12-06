# 05 — Analytics and Selection Audit

## Verified
- `Responses.jsx` renders KPI cards (`Total Responses`, `Completed`, `Completion Rate`) with safe fallbacks and `Submissions Over Time` Recharts `BarChart` from `analytics.timeline`.
- Respects `appliedRange` and `appliedSearch` (not draft inputs), refreshes analytics on single and bulk deletion, and isolates stale analytics responses via `analyticsSeqRef`.
- Card/Table view toggle preserves individual delete actions and file preview/download.
- Selection is scoped to the current page, resets on form/page/filter change and successful deletion, and preserves selection on failed deletion.
- In-flight `isMutating` guards disable checkboxes, select-all, clear selection, delete buttons, and pagination.
