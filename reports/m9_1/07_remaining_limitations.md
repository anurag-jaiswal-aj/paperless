# Remaining Limitations

While Milestone M9 and M9.1 successfully verify the form duplication functionality, the following architectural boundaries and limitations are documented for future milestones:

1. **Standalone MongoDB Incompatibility**:
   - `withRequiredTransaction` strictly fails closed if Paperless is connected to a standalone MongoDB instance (`Single`), throwing `ReplicaSetRequiredError` (503). Production deployments must run on a MongoDB replica set (`--replSet rs0`) or sharded cluster.

2. **Dangling Visibility Rules Clearing**:
   - If an existing form contained corrupted data (e.g., a `visibilityRule.targetQuestionId` that referenced a non-existent question or a question in another form), the duplicate operation sanitizes the rule by resetting `visibilityRule` to `null`. This prevents cross-form data leaking or broken client state, but means corrupted rules are cleared rather than repaired.

3. **Title Length Truncation**:
   - Form titles are constrained to 200 characters. When cloning a form with a title near the limit, the base title is truncated up to `200 - ' (Copy)'.length` before appending the suffix.

4. **Response Non-Duplication**:
   - As designed, responses are not duplicated. The duplicated form starts as a clean `draft` with 0 responses.
