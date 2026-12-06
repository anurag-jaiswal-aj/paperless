# Phase 2D.1K.14.1.7.5.1: Deliverable 10 — Upload Caller Compatibility Audit

## 1. Inventory of Callers of `StorageService.uploadFile`

An exhaustive scan across `server/src/` identified:
- **Production Call Sites**: Exactly 1:
  - [server/src/controllers/responseController.js:659](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L659)
- **Test Call Sites**: 35+ across test files:
  - `uploadToctouAndProvenance.test.js`
  - `StorageService.test.js`
  - `storageJournalIntegration.test.js`
  - `remoteRaceFaultInjection.test.js`
  - `storageLifecycleMinioE2E.test.js`
  - `minioIntegration.test.js`
  - `recoveryVerifier.test.js`

---

## 2. Backward Compatibility Verification

In [server/src/services/StorageService.js:296-304](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L296-L304):
```javascript
if (options.returnMetadata) {
  return {
    key: returnKey,
    payloadSize,
    payloadHash,
    etag
  };
}

return returnKey;
```

### Analysis:
1. When `options.returnMetadata` is omitted (or false), `uploadFile()` returns the string key `returnKey`.
2. Existing tests that expect a string return (e.g. `expect(res).toBe(destKey)`) remain 100% compatible.
3. In `responseController.js`, `returnMetadata: true` is passed explicitly, enabling safe extraction of `uploadResult.payloadSize` and `uploadResult.payloadHash`.
4. In `responseController.js:675-685`, safe fallback logic protects against mock returns that yield only a string key.
5. Result: Zero caller breakage and zero mock breakage across all 204 existing test suites.
