# 03. AI Search Isolation

Added `M11.2: AI summary, themes, and categorization receive appliedRange but never receive search parameter` in `client/src/pages/Responses.test.jsx`:
- Applies both `search=refund` and `startDate=2026-11-01&endDate=2026-11-15`.
- Triggers `Generate Summary`, `Extract Themes`, and `Categorize`.
- Asserts all 3 `api.post` calls contain `startDate=2026-11-01&endDate=2026-11-15` and none contain `search=`.
