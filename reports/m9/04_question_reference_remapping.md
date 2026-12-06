# M9 — Question Reference Remapping

- Built `idMap` mapping every source `question._id` to a newly generated `mongoose.Types.ObjectId()`.
- Deep-cloned `validation` and `visibilityRule`, remapping `visibilityRule.targetQuestionId` via `idMap`. Dangling/external references are cleared (`null`) rather than pointing back to the source form.
