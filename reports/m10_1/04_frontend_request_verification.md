# 04. Frontend Request Verification

## 1. Applied Range vs Draft Input Separation
In `client/src/pages/Responses.jsx`:
- User inputs in the datepicker controls update `startDateInput` and `endDateInput`.
- The active data filter is stored separately in `appliedRange` (default `{ startDate: '', endDate: '' }`).
- `buildDateQuery(appliedRange)` is passed to all three AI endpoints:
  ```javascript
  const dateQs = buildDateQuery(appliedRange);
  await api.post(`/api/ai/responses/summary/${id}${dateQs ? `?${dateQs}` : ''}`);
  ```
- Uncommitted edits in the input fields do not alter `appliedRange` and are completely ignored by AI generation calls.

## 2. In-Flight AI Request Invalidation & State Reset
During M10.1, independent audit (Agent B) identified that an in-flight AI request could resolve after a user applied or cleared a date filter, causing stale AI output to overwrite the reset state.

This was resolved directly in `handleApplyDateFilter` and `handleClearDateFilter`:
```javascript
summarySeqRef.current++;
themesSeqRef.current++;
categoriesSeqRef.current++;
setGeneratingSummary(false);
setGeneratingThemes(false);
setGeneratingCategories(false);
setSummary('');
setThemes(null);
setCategories(null);
```
- Invalidation sequence counters (`summarySeqRef`, `themesSeqRef`, `categoriesSeqRef`) immediately invalidate in-flight AI calls.
- In-flight responses that resolve after filter change are discarded (`seq !== summarySeqRef.current`).
- Loading states (`generating*`) are reset to allow immediate subsequent generation under the new filter without stuck disabled buttons.
- In addition, the error card Retry button now calls `fetchData(appliedRange)` to preserve the active filter upon retry.

## 3. Regression Coverage
In `client/src/pages/Responses.test.jsx`:
- Verified uncommitted draft dates do not leak to AI queries.
- Verified `Apply` propagates `?startDate=...&endDate=...` to summary, themes, and categorization.
- Verified `Clear` restores unfiltered requests and resets `api.post` call parameters.
- Verified with deferred Promises that an in-flight AI summary request does not overwrite state or leave buttons disabled when the filter changes before the response arrives.
