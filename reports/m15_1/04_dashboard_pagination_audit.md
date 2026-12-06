# 04 — Dashboard Pagination Audit

## Verified
- `GET /api/forms` supports `page`, `limit`, `search` (trimmed, 100-char bounded, regex-escaped), and `status` (`draft`, `published`, `closed` allowlist).
- `Dashboard.jsx` renders `Previous`, `Page X of Y`, `Next` when `totalPages > 1` and preserves backward compatibility when `pagination` is omitted.

## Corrected in M15.1
- Added `requestSeqRef` stale-request protection in `fetchForms`.
- Wired `handleSearchChange`, `handleStatusChange`, and `clearFilters` to trigger `fetchForms(1, ...)` when `serverPaginatedRef.current` is true.
- Kept search/status filter bar visible when `hasActiveFilters` is true even if `forms.length === 0`.
- Updated `handleDuplicate` and `confirmDeleteForm` to refresh the current page and active filters.
