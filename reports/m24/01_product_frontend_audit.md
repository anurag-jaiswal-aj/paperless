# M24 Product & Frontend UX Audit

Inspected `Dashboard.jsx`, `FormBuilder.jsx`, `PublicForm.jsx`, `Responses.jsx`.

## Findings
- **[High]** `Dashboard.jsx:99-111, 410-415`: `handleCreateForm` lacks `creatingForm` loading/disabled state (double-click creates duplicate forms) and omits a success toast.
- **[High]** `Responses.jsx:335-367, 589-594`: `handleExport` lacks `exporting` loading/disabled state and never calls `URL.revokeObjectURL(url)`.
- **[High]** `FormBuilder.jsx:1007-1021, 1732-1913`: `showAIModal`, `showImproveModal`, and `showConsultantModal` lack `role="dialog"`, `aria-modal="true"`, Escape/backdrop close, and `handleConsultant` leaves an empty modal open on error.
- **[Medium]** `Dashboard.jsx:176-187`, `Responses.jsx:577-596`: Headers lack `flex-wrap` / `flex-col sm:flex-row` for narrow mobile screens.
- **[Medium]** `Dashboard.jsx:374-430`: Create Form modal lacks `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape/backdrop close.
- **[Medium]** `FormBuilder.jsx:814-837, 1724-1729`: `handleAddQuestion` lacks `addingQuestion` loading/disabled state.
- **[Medium]** `FormBuilder.jsx:1286-1318, 1398-1409, 1456-1461, 1553-1565`: Title, description, question label inputs, and icon-only delete buttons lack `aria-label`.
- **[Medium]** `PublicForm.jsx:540-545, 574-581`: Non-grouped required fields omit `<span className="sr-only"> (required)</span>` and top-level error banner lacks `role="alert"`.
- **[Medium]** `Responses.jsx:579-584`: Missing direct "Edit Form" link to `/builder/${id}`.
- **[Low]** `Responses.jsx:208-211, 226-229`: Silent `console.error` on pagination/analytics refresh failure; `Dashboard.jsx:304-342` 5-button `grid-cols-2` orphan slot; `PublicForm.jsx:523-531` draft preview lacks "Back to Builder" link.
