# M53 — Index Creation & Startup Lifecycle

- **`autoIndex` / `autoCreate`:** Neither is set in `server/src/server.js` (`connectDB`, lines 122–138) or any model; Mongoose's default (`autoIndex: true`) is active in **all** environments.
- **Runtime `createIndexes()` / `syncIndexes()`:** No production service, controller, or startup script calls `createIndexes()` or `syncIndexes()`.
- **Test `createIndexes()` / `.init()`:** `server/src/testUtils/replSetHelper.js:42` calls `Model.createIndexes()` explicitly; several unit/integration tests call `Model.init()` / `Model.createIndexes()`.
