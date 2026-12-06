# 03. Frontend Implementation

## 1. UI Controls (`client/src/pages/Responses.jsx`)
- Added `Keyword search` input (`id="responses-search"`, `maxLength={200}`, `placeholder="Search responses..."`) inside the existing filter form.
- Separated draft `searchInput` from `appliedSearch` so typing does not trigger premature API calls.
- Submitting **Apply** trims `searchInput`, updates `appliedSearch` and `appliedRange`, resets pagination to page 1, invalidates in-flight AI requests, and fetches matching responses + analytics.
- Clicking **Clear** resets `searchInput`, `startDateInput`, `endDateInput`, `appliedSearch`, and `appliedRange`.
- Active filter badge displays `Search: “...”` alongside `Filtered (UTC): ...`.
- Empty state displays `"No matching responses"` with a `"Clear filters"` button when search or date filters are active.
