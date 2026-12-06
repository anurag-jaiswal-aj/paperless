# 00. Initial Audit

## 1. Data Model & Schema Audit
Inspection of `server/src/models/response.js` and `server/src/models/question.js` established:
1. **Answer Storage:** `Response.answers` is an array of `{ questionId: ObjectId, value: Mixed }`.
2. **Question Association:** Question labels are not stored in `Response`; they are populated on read via `.populate('answers.questionId', 'label type')` or fetched separately in `exportResponses`.
3. **Searchable Answer Types:**
   - `short_text`, `long_text`, `email`, `single_choice`, `dropdown`, `date` -> stored as `string`.
   - `multiple_choice`, `checkbox` -> stored as `string[]`.
   - `file` -> stored as `{ key, originalName, mimeType, size, ... }` (Object).
   - `number`, `rating` -> stored as `number`.
4. **Decision on Question Labels:** Searching question labels is excluded because every response in a form shares the same questions; keyword search targets respondent-submitted textual answer values.
5. **Non-Searchable Fields:** File objects, storage keys, `submittedBy`, `idempotencyKey`, and internal metadata are excluded.
