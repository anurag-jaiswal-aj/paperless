# 10. Remaining Limitations

## 1. Documented Scope Boundaries

1. **AI Output Caching Across Date Ranges:**
   - AI summaries, themes, and categorizations are computed on-demand for the selected date range.
   - There is currently no persistent database caching of AI insights keyed by `(formId, startDate, endDate)`. When a user toggles between date ranges, AI queries re-fetch from the AI service.

2. **Custom Categories in Frontend UI:**
   - The frontend currently provides fixed category presets or simple input for categorization; the newly added server-side limits (15 categories, 50 chars each, case-insensitive uniqueness) are enforced strictly on the backend.
   - Future UI enhancements could add client-side character counters and real-time duplicate category warnings in the frontend modal.

3. **Timezone Representation:**
   - Date ranges continue to operate under the established UTC date-only contract (`00:00:00.000Z` to next day `00:00:00.000Z` half-open) established in M7 and hardened in M7.1. Custom user-local timezone offsets are not yet supported.
