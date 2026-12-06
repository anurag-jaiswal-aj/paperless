# 09. Remaining Limitations

## 1. Documented Limitations
1. **Null-Byte (`\0`) Handling:** `parseSearchParam` does not explicitly reject `\0` bytes in `search`; MongoDB PCRE rejects them if supplied.
2. **Unanchored Substring Scan Within Form Slice:** Case-insensitive substring `$regex` on `answers.value` scans documents within the `formId` (and optional `createdAt`) index slice.
3. **Question Labels Excluded:** Keyword search matches respondent-submitted textual answer values, not question labels.
4. **AI Endpoints Unchanged:** Per M11 scope, AI summary, themes, and categorization continue to filter by `appliedRange` only.
