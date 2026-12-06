# AI Endpoint Audit

## 1. Inventory of AI Endpoints

The Paperless backend exposes the following AI operations:

### 1. Questions Generation
- **Endpoint**: `POST /api/ai/questions/generate`
- **Method / Controller**: `generateQuestionsHandler`
- **Purpose**: Generates questions based on a topic and optional form context.
- **Date Filtering**: Not applicable (operates on form structure, not responses).

### 2. Writing Improvement
- **Endpoint**: `POST /api/ai/writing/improve`
- **Method / Controller**: `improveWritingHandler`
- **Purpose**: Rewords questions/descriptions for clarity.
- **Date Filtering**: Not applicable.

### 3. Form Consultant
- **Endpoint**: `POST /api/ai/consultant/:formId`
- **Method / Controller**: `consultantHandler`
- **Purpose**: Analyzes form questions and structure for quality.
- **Date Filtering**: Not applicable.

### 4. Response Summary
- **Endpoint**: `POST /api/ai/responses/summary/:formId`
- **Method / Controller**: `responseSummaryHandler`
- **Frontend Trigger**: "Generate Summary" in `Responses.jsx`
- **Date Range Support**: Yes (`startDate`, `endDate`).
- **Population Filtering**: Excludes uncommitted pending responses (`commitStatus: { $ne: 'pending' }`).
- **Authorization**: Form ownership enforced (403 for non-owners, 404 for missing forms, 409 for forms being deleted).

### 5. Theme Extraction
- **Endpoint**: `POST /api/ai/responses/themes/:formId`
- **Method / Controller**: `responseThemesHandler`
- **Frontend Trigger**: "Extract Themes" in `Responses.jsx`
- **Date Range Support**: Yes (`startDate`, `endDate`).
- **Population Filtering**: Excludes uncommitted pending responses (`commitStatus: { $ne: 'pending' }`).
- **Authorization**: Form ownership enforced (403 for non-owners, 404 for missing forms, 409 for forms being deleted).

### 6. Response Categorization
- **Endpoint**: `POST /api/ai/responses/categorize/:formId`
- **Method / Controller**: `responseCategorizeHandler`
- **Frontend Trigger**: "Categorize" in `Responses.jsx`
- **Date Range Support**: Yes (`startDate`, `endDate`).
- **Input Payload**: Optional `allowedCategories` array.
- **Population Filtering**: Excludes uncommitted pending responses (`commitStatus: { $ne: 'pending' }`).
- **Authorization**: Form ownership enforced (403 for non-owners, 404 for missing forms, 409 for forms being deleted).
