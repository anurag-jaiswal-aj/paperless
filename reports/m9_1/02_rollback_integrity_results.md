# Rollback Integrity Results

## 1. Rollback Mechanism Verification

When cloning a form, the backend performs two major datastore insertions:
1. `Form.create([ ... ], { session })`
2. `Question.insertMany(duplicatedQuestions, { session })`

Both operations are wrapped within `session.withTransaction(...)` in `withRequiredTransaction` (`server/src/utils/dbTransaction.js`).

If any operation throws an unhandled error inside `withTransaction`, MongoDB aborts the multi-document transaction:
- The newly created `Form` document is discarded from the database.
- Any partially inserted `Question` documents are discarded.
- No orphan records remain in either collection.
- The source form and its source questions remain completely untouched.

## 2. Multi-Collection Rollback Test Audit

In `server/src/controllers/formController.test.js` (`it('rolls back both Form and Question creations atomically when Question.insertMany fails')`):
- `Question.insertMany` is stubbed using `vi.spyOn(Question, 'insertMany').mockRejectedValueOnce(new Error('Simulated DB failure'))`.
- Baseline counts are taken:
  ```js
  const formsBefore = await Form.countDocuments({ ownerId: testUser._id });
  const questionsBefore = await Question.countDocuments({});
  ```
- The endpoint is called: `POST /api/forms/:id/duplicate`.
- Expects response status `500`.
- Verifies post-execution counts:
  ```js
  const formsAfter = await Form.countDocuments({ ownerId: testUser._id });
  const questionsAfter = await Question.countDocuments({});
  expect(formsAfter).toBe(formsBefore);
  expect(questionsAfter).toBe(questionsBefore);
  ```
- Verifies integrity of the source document:
  ```js
  const sourceFormAfter = await Form.findById(form._id);
  expect(sourceFormAfter).not.toBeNull();
  expect(sourceFormAfter.title).toBe('Rollback Form');
  const sourceQAfter = await Question.findById(originalQ._id);
  expect(sourceQAfter).not.toBeNull();
  expect(sourceQAfter.label).toBe('Q1');
  ```

## 3. Results & Findings
- **Rollback Consistency**: Multi-document rollback verified on an actual MongoDB replica set (`MongoMemoryReplSet`).
- **No Dirty Reads / Leaks**: Form count and Question count remained invariant before and after the aborted attempt.
- **Source Intactness**: Source form and question properties remain unmodified.
