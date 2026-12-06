# M56 — Application Schema & Model Compatibility Inventory

## Models & Consumers Inspected
- `server/src/models/user.js`, `form.js`, `question.js`, `response.js`, `storageJournal.js`, `submissionReservation.js`, `deletionCleanupJob.js`, `appWorker.js`
- `server/src/controllers/formController.js`, `responseController.js`, `authController.js`
- `client/src/pages/PublicForm.jsx`, `FormBuilder.jsx`

## Implicit Mongoose Schema Behavior Risks
1. **`strict: true` (default)**: Old app instances silently strip unknown fields on `create()`/`save()`/`findOneAndUpdate()`, risking data loss if an old instance re-saves a document during mixed-version or rollback scenarios.
2. **`.lean()` reads**: Controllers (`formController.js`, `responseController.js`) heavily use `.lean()`, which bypasses Mongoose defaults, getters, and virtuals. Historical documents missing a newly added field return `undefined` rather than the schema default.
3. **`findOneAndUpdate` / `updateOne` without `runValidators: true`**: Atomic CAS updates in workers/services often omit `runValidators: true`, bypassing `enum` and `min`/`max` checks.
4. **`Mixed` types (`Question.validation`, `Question.visibilityRule`, `Response.answers.value`)**: Shape contracts are enforced only in controllers and frontend, not at the Mongoose schema level.

## Prioritized Hypothetical Schema Change Matrix
*(All 5 scenarios below are hypothetical examples grounded in Paperless's actual schemas.)*

| Hypothetical Change | Old App + Old Schema | Old App + Expanded Schema | New App + Expanded Schema | New App + Contracted Schema | Old App Rollback After Expansion | Old App Rollback After Contraction |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. [HIGH] Add required `Form.organizationId`** | OK | OK (if optional/null) | OK (dual-write + backfill) | OK | Safe (omits field on create) | **BREAKS** (`required: true` validation fails) |
| **2. [HIGH] Narrow `StorageJournal.status` enum (drop `'CREATED'`)** | OK | OK | OK (`LEGACY_STATUS_MAP`) | OK (after backfill) | Safe | **BREAKS** if old app writes `'CREATED'` |
| **3. [MEDIUM] Rename `Question.label` → `Question.prompt`** | OK | OK | OK (dual-write + read fallback) | OK (new UI) | Safe, but new docs lack `prompt` | **BREAKS** (`label` required + UI empty) |
| **4. [MEDIUM] Change `Response.answers[].value` (`file`) string → object** | OK | OK (`Mixed`) | OK (normalize on read) | OK (after backfill) | **RISKY** (old app expects string) | **BREAKS** on all new-format responses |
| **5. [LOW] Remove deprecated `User.refreshTokens`** | OK | OK (if dual-written) | OK | OK | Safe only if dual-written | **BREAKS** (`authController.js:838` selects it) |
