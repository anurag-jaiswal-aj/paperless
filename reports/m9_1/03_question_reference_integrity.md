# Question Reference Integrity Audit

## 1. Context & Objective

In Paperless, questions within a form may define conditional visibility rules (`visibilityRule`), specifying that a question is visible only if another question (`visibilityRule.targetQuestionId`) satisfies a given condition.

When cloning a form:
1. All questions receive new `_id` values.
2. If Question B depended on Question A in the original form, Question B' (the clone) must depend on Question A' (the cloned counterpart).
3. If Question B references a non-existent or external question ID (corrupted or foreign reference), the cloned question must NOT retain that dangling/foreign ID, which could lead to cross-form information disclosure or invalid client state.

## 2. Implementation Audit

In `server/src/controllers/formController.js:3085–3114`:
```js
const idMap = new Map();
for (const q of sourceQuestions) {
  idMap.set(q._id.toString(), new mongoose.Types.ObjectId());
}

const duplicatedQuestions = sourceQuestions.map((q) => {
  const newId = idMap.get(q._id.toString());
  let remappedVisibility = null;
  if (q.visibilityRule && typeof q.visibilityRule === 'object') {
    const clonedRule = JSON.parse(JSON.stringify(q.visibilityRule));
    const oldTargetId = clonedRule.targetQuestionId ? String(clonedRule.targetQuestionId) : null;
    if (oldTargetId && idMap.has(oldTargetId)) {
      clonedRule.targetQuestionId = idMap.get(oldTargetId);
      remappedVisibility = clonedRule;
    }
  }

  return {
    _id: newId,
    formId: newForm._id,
    type: q.type,
    label: q.label,
    required: Boolean(q.required),
    order: q.order,
    options: Array.isArray(q.options) ? [...q.options] : [],
    validation: q.validation && typeof q.validation === 'object' ? JSON.parse(JSON.stringify(q.validation)) : {},
    visibilityRule: remappedVisibility,
    version: 0
  };
});
```

### Analysis of the Remapping Algorithm:
1. **Pre-Allocation**: An `idMap` is constructed mapping every source question ID string to a newly allocated `mongoose.Types.ObjectId()`.
2. **Deep Cloning**: `q.visibilityRule` is cloned via JSON serialization, avoiding shared reference mutation.
3. **Internal Reference Remapping**: If `oldTargetId` exists in `idMap`, `clonedRule.targetQuestionId` is assigned the mapped new `ObjectId`.
4. **External/Dangling Reference Clearing**: If `oldTargetId` is not present in `idMap`, `remappedVisibility` defaults to `null`. This fail-safe guarantees that neither foreign question IDs nor orphaned IDs are propagated to the clone.
5. **Validation Rules Integrity**: `q.validation` is deep-cloned, preserving all M6/M6.1/M6.2 validation constraints (`min`, `max`, `minLength`, `maxLength`, `pattern`).

## 3. Test Verification

Verified by regression test in `server/src/controllers/formController.test.js`:
- `clears dangling or external targetQuestionId references when duplicating`: Confirms that a question referencing an external `targetQuestionId` produces `visibilityRule: null` on the clone.
- Primary duplication test verifies that `dupQ2.visibilityRule.targetQuestionId` strictly matches `dupQ1._id` and does not equal the original question ID.
