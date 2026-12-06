# 03. AI Endpoint Consistency

## 1. Audit of AI Endpoints Consuming Responses
The three response intelligence endpoints in `server/src/controllers/aiController.js` were audited:
- `POST /api/ai/responses/summary/:formId` (`responseSummaryHandler`)
- `POST /api/ai/responses/themes/:formId` (`responseThemesHandler`)
- `POST /api/ai/responses/categorize/:formId` (`responseCategorizeHandler`)

## 2. Invariants Verified
1. **Form Authorization & Ownership:**
   - Every endpoint verifies `form.ownerId.toString() !== req.user.id` and returns HTTP 403 `Not authorized to view this form`.
   - Deleted or deleting forms (`form.status` in `['deleting', 'delete_failed']`) return HTTP 409.
2. **Tenant & Form Isolation:**
   - `buildSafeResponseDataset` filters by `formId: form._id`. No responses from other forms can leak into the dataset.
3. **Pending Response Exclusion:**
   - `commitStatus: { $ne: 'pending' }` ensures incomplete or uncommitted draft submissions are never processed by AI.
4. **Parameter Ingestion:**
   - Handlers merge query parameters and body: `const filterOptions = { ...(req.query || {}), ...(req.body || {}) };`.
   - Date range parameters (`startDate`, `endDate`) passed in query or body are parsed and validated identically.
5. **AI Service Invocation:**
   - If no responses match the query, handlers return empty/safe structures without invoking `AIService`.
   - When matching responses exist, `AIService` receives only the filtered, sanitized responses.
   - Note: Unit tests utilize mocked `AIService` implementations to verify dataset construction without incurring third-party API costs or network dependencies.
