# M21 Product & Frontend UX Audit

## 1. `Responses.jsx`

1. **AI Insights vs `appliedSearch` Isolation (High Priority):**
   - `fetchResponses`, `refreshAnalytics`, and `handleExport` all use `buildFilterQuery(appliedRange, appliedSearch)` (lines 194, 217, 337).
   - In contrast, `handleGenerateSummary` (line 373), `handleExtractThemes` (line 393), and `handleCategorize` (line 413) use `buildDateQuery(appliedRange)`, **ignoring `appliedSearch`**.
   - **Assessment:** AI insights should either respect `appliedSearch` (if backend `/api/ai/responses/*` supports `search`) or display an explicit scope indicator when `appliedSearch` is active. Currently, a user who filters by keyword sees filtered KPIs, charts, and response rows, then clicks "Generate Summary" and gets an unlabelled summary of the unfiltered dataset—creating a silent data-mismatch trap.
2. **Table View 4-Column Cap (Medium-High Priority):**
   - Lines 1060 & 1072 hardcode `(form?.questions || []).slice(0, 4)`, silently hiding all questions after the 4th in Table View with no indicator (`+N more columns`), no horizontal scroll option for all columns, and no column picker.
3. **Bulk Actions & Selection (Low-Medium):**
   - Bulk selection (`selectedIds`) is page-scoped (`Select all on page`) and clears on pagination/filter/deletion, which is safe. However, there is no bulk export for selected rows, and `getResponseDisplayLabel` (lines 454, 467) falls back to `#Unknown` when AI categorization references responses not on the current page.

## 2. `PublicForm.jsx`

1. **Grouped Controls Accessibility (`single_choice`, `multiple_choice`/`checkbox`, `rating`) (High Priority / WCAG A/AA Gap):**
   - Line 539 renders `<label htmlFor={`question-${question._id}`}>` for every question, but:
     - `single_choice` (lines 322–340) renders a `<div>` of `<input type="radio">` without `id="question-${questionId}"`, `<fieldset>`/`<legend>`, `role="radiogroup"`, `aria-labelledby`, `aria-invalid`, or `aria-describedby`.
     - `multiple_choice` / `checkbox` (lines 342–365) renders a `<div>` of `<input type="checkbox">` without `id="question-${questionId}"`, `<fieldset>`/`<legend>`, `role="group"`, `aria-labelledby`, `aria-invalid`, or `aria-describedby`.
     - `rating` (lines 387–406) renders a `<div>` of `<button>` elements with `aria-pressed` but no `id="question-${questionId}"`, `role="group"` / `aria-labelledby`, `aria-invalid`, or `aria-describedby`.
   - **Broken Error Focus:** In `handleSubmit` (line 184), `document.getElementById(\`question-${firstInvalidId}\`)?.focus()` silently fails (returns `null`) whenever the first invalid question is `single_choice`, `multiple_choice`, or `rating`.

## 3. `FormBuilder.jsx` & `Dashboard.jsx`

- **`Dashboard.jsx`:** `serverPaginatedRef.current` only flips to `true` after `pagination.pages > 1` (line 67). Once `true`, `handleSearchChange` fires `fetchForms(1, nextSearch, statusFilter)` on every keystroke without debouncing, causing redundant API calls and loading-spinner flashes.
- **`FormBuilder.jsx`:** Top action bar (`Preview`, `Copy Link`, `Responses`, `Settings`) and inline `Form Settings` panel work well, though `Settings` is an inline collapsible form rather than a modal/drawer, pushing the form title/questions down when opened.

## 4. Top 3 Highest-Value User-Facing Fixes

1. **Fix `PublicForm.jsx` grouped control semantics & error focus:** Wrap `single_choice`, `multiple_choice`, and `rating` in `<fieldset>`/`<legend>` (or `role="radiogroup"`/`role="group"` with `aria-labelledby`, `aria-invalid`, `aria-describedby`) and ensure `handleSubmit` focuses the first interactive control in the invalid group.
2. **Resolve `Responses.jsx` AI insights vs `appliedSearch` mismatch:** Either pass `appliedSearch` to AI endpoints (if supported) or show an explicit scope badge/banner when `appliedSearch` is active.
3. **Address `Responses.jsx` Table View 4-column cap:** Either allow horizontal scrolling of all columns or show a clear `+N hidden columns` indicator.
