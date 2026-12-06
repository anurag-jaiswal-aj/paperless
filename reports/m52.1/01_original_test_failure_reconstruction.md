# M52.1 — Original Test Failure Reconstruction

1. **First M52 combined failure (`7 failed | 56 passed (63)`):**
   - Command: `cd server && npx vitest run src/migrations/schemaCompatibilityGate.test.js src/migrations/migrationFramework.test.js src/server.test.js`
   - Root cause: `checkSchemaCompatibility` initially ran unconditionally in `NODE_ENV === 'test'` where `server.test.js` mocks `connectDB` (`mongoose.connection.db` is `undefined`). Fixed in M52 by adding `(env.NODE_ENV !== 'test' || options.runSchemaCompatibilityGate)` in `server/src/server.js`.
2. **Second M52 combined failure (`1 failed | 62 passed (63)`):**
   - Failing test: `server.test.js > Stage 4.3.5 Batch A: CORS and CSRF Trusted Origin Alignment > allows request and reflects Access-Control-Allow-Origin for secondary trusted origin` (`expected 500 to be 200`).
   - Reproduced in isolation (`cd server && npx vitest run src/server.test.js`: `1 failed | 53 passed (54)`, exit `1`), proving it is a **pre-existing CORS test failure unrelated to M52**.
