# 10. Remaining Limitations

1. **Unanchored Substring Scan:** `'answers.value': { $regex, $options: 'i' }` cannot use an index on `answers.value` and scans documents within the `formId` + `createdAt` slice.
2. **Question Labels Excluded:** Search targets submitted answer values, not question labels.
3. **AI Endpoints:** AI summary, themes, and categorization remain date-range-only.
