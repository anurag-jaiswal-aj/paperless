# 05. Allowed Categories Validation

## 1. Overview
In Milestone 10, the category validation pipeline for `POST /api/ai/forms/:id/categorize` was comprehensively hardened to protect against invalid payloads, denial-of-service via huge arrays or strings, prompt-injection attempts via excessively long category labels, and duplicate/empty category entries.

## 2. Validation Constraints
The `responseCategorizeHandler` in `server/src/controllers/aiController.js` enforces the following fail-closed validation rules prior to invoking `AIService.categorizeResponses`:

1. **Array Requirement:** `allowedCategories` must be an Array. Non-array inputs (objects, strings, numbers, null, boolean) are rejected with HTTP 400 (`allowedCategories must be an array of category strings`).
2. **Cardinality Bounds:**
   - Minimum: Array length must be at least 1. Empty arrays are rejected with HTTP 400 (`allowedCategories must contain at least one category`).
   - Maximum: Array length must not exceed 15 categories. Excessive arrays are rejected with HTTP 400 (`allowedCategories cannot exceed 15 categories`).
3. **Item Type and Non-Empty Check:**
   - Every item must be a string. Non-string elements (null, number, object, array) are rejected with HTTP 400 (`Each category must be a non-empty string`).
   - Every category string must have length > 0 after trimming. Whitespace-only or empty strings are rejected with HTTP 400 (`Each category must be a non-empty string`).
4. **Length Limitation:**
   - Maximum character length per category is 50 characters (`trimmed.length > 50`). Oversized strings are rejected with HTTP 400 (`Category names cannot exceed 50 characters`).
5. **Deduplication:**
   - Categories are checked case-insensitively for duplicates (`seen.has(lower)`). Duplicates are rejected with HTTP 400 (`Duplicate categories are not allowed`).
6. **Sanitization:**
   - Valid categories are trimmed (`trimmed = cat.trim()`) and passed as a clean list of unique categories to `AIService.categorizeResponses(dataset, sanitizedCategories)`.

## 3. Code Implementation
```javascript
if (!Array.isArray(allowedCategories)) {
  return res.status(400).json({
    message: 'allowedCategories must be an array of category strings',
  });
}

if (allowedCategories.length === 0) {
  return res.status(400).json({
    message: 'allowedCategories must contain at least one category',
  });
}

if (allowedCategories.length > 15) {
  return res.status(400).json({
    message: 'allowedCategories cannot exceed 15 categories',
  });
}

const sanitizedCategories = [];
const seen = new Set();

for (const cat of allowedCategories) {
  if (typeof cat !== 'string') {
    return res.status(400).json({
      message: 'Each category must be a non-empty string',
    });
  }
  const trimmed = cat.trim();
  if (!trimmed) {
    return res.status(400).json({
      message: 'Each category must be a non-empty string',
    });
  }
  if (trimmed.length > 50) {
    return res.status(400).json({
      message: 'Category names cannot exceed 50 characters',
    });
  }
  const lower = trimmed.toLowerCase();
  if (seen.has(lower)) {
    return res.status(400).json({
      message: 'Duplicate categories are not allowed',
    });
  }
  seen.add(lower);
  sanitizedCategories.push(trimmed);
}
```

## 4. Test Coverage
The suite in `server/src/controllers/aiController.test.js` exercises all negative and positive paths:
- Non-array inputs (`"Feedback"`, `{ cat: "Feedback" }`, `null`, `123`) -> 400.
- Empty array `[]` -> 400.
- Array with >15 items (16 strings) -> 400.
- Array with non-string items (`[123]`, `[null]`, `[{}]`) -> 400.
- Array with empty or whitespace-only strings (`[""]`, `["   "]`) -> 400.
- Category exceeding 50 characters (`"A".repeat(51)`) -> 400.
- Duplicate categories (`["Bug", "bug"]`, `["Feature", "Feature"]`) -> 400.
- Valid categories with whitespace padding (`["  Bug  ", " Feature "]`) -> sanitized to `["Bug", "Feature"]` and successfully processed.
