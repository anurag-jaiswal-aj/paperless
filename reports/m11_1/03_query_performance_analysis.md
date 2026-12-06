# 03. Query Performance Analysis

- **Index Scoping & Sorting:** `{ formId: 1, createdAt: -1, _id: -1 }` scopes the query to a single form (and optional date range) and satisfies the sort order.
- **Keyword Predicate:** `'answers.value': { $regex, $options: 'i' }` is an unanchored substring match and **cannot** use an index on `answers.value`; MongoDB evaluates it by scanning documents within the `formId` + `createdAt` slice.
- **Assessment:** This is the safest maintainable approach for Paperless's current scale without introducing external search infrastructure or speculative indexes.
