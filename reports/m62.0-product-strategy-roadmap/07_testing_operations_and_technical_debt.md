# M62.0 — Testing, Operations and Technical Debt

## 1. Required M62 Test Categories
- Workspace isolation (cross-tenant IDOR prevention)
- Role enforcement matrix (`owner`, `admin`, `editor`, `viewer`)
- Invitation lifecycle & ownership transfer
- Concurrent edits & mid-session revocation
- Migration compatibility (`INDEX_MANAGEMENT_MODE=managed`)

## 2. Open M61 Baseline Qualifications
- `server/src/server.js:140` (`_indexManagementMode` unused-var lint error)
- 3 pre-existing unformatted test files (`dockerNetworkConnectivity.test.js`, `server.test.js`, `backupTooling.test.js`)
- `replicateTooling.test.js` CWD-dependency (passes 20/20 from `server/`, fails 2/20 from repo root)

## 3. Technical Debt Sequencing
- **Before M62:** Centralize `authorizeWorkspaceAction` middleware/service (replacing 22 `ownerId` checks in `formController.js` and 7 in `responseController.js`).
- **During M62:** Incrementally decompose `FormBuilder.jsx` (2,293L) as collaboration UI is added.
- **After M62:** Full god-controller service extraction (`TD-S1`), `server.js` split (`TD-S3`), `react-beautiful-dnd` migration (`TD-C4`).
