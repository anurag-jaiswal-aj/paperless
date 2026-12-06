# 02. Null-Byte Remediation

Updated `parseSearchParam` in `server/src/utils/searchQuery.js`:
```javascript
if (search.includes('\0')) {
  return { error: 'Invalid search parameter: null bytes are not allowed' };
}
```
Added unit tests in `searchQuery.test.js` (standalone, embedded, multiple, adjacent to regex metacharacters) and HTTP 400 integration tests in `responseController.test.js` across `getResponses`, `getAnalytics`, and `exportResponses`.
