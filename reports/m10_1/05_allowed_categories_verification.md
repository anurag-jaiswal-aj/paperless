# 05. Allowed Categories Verification

## 1. Validation Contract
`responseCategorizeHandler` in `server/src/controllers/aiController.js` enforces the following contract when `req.body.allowedCategories` is provided:

| Constraint | Rule | HTTP Status & Error Message |
|---|---|---|
| Type | Must be Array | 400: `allowedCategories must be an array of strings` |
| Minimum Cardinality | Length $\ge 1$ | 400: `allowedCategories cannot be empty when provided` |
| Maximum Cardinality | Length $\le 15$ | 400: `allowedCategories cannot contain more than 15 categories` |
| Element Type | String | 400: `Each category in allowedCategories must be a string` |
| Non-empty / Trimmed | Trimmed length $\ge 1$ | 400: `Category names cannot be empty or whitespace only` |
| Maximum Element Length | Trimmed length $\le 50$ | 400: `Category names cannot exceed 50 characters` |
| Uniqueness | Case-insensitive deduplication | 400: `Duplicate categories are not allowed in allowedCategories` |

## 2. Optional Behavior
- When `allowedCategories` is `undefined`, validation is bypassed and `sanitizedCategories` remains `undefined`.
- In `server/src/services/AIService.js`, omitting `allowedCategories` safely falls back to standard categories:
  `['Feedback', 'Bug Report', 'Feature Request', 'Inquiry', 'Other']`.
- This ensures full backward compatibility for existing callers.

## 3. Security Boundary
All validation rules execute prior to database lookups or AI service calls. Malicious payloads (excessive elements, giant text buffers, prompt-injection sequences) fail closed immediately without resource consumption.
