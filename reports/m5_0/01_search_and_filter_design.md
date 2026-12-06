# 01 — Search and Filter Design (M5.0)

`useMemo` filters `forms` by trimmed, case-insensitive `searchQuery` against `form.title` and `statusFilter` (`all`, `draft`, `published`, `closed`) without mutating Redux state or issuing extra API calls.
