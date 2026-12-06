# 07. Remaining Limitations

## 1. Scope and Architectural Boundaries

1. **AI Service Mocking in Test Suites:**
   - Automated tests in `server/src/controllers/aiController.test.js` mock `AIService` to test dataset construction, parameter validation, and error propagation without external API costs or non-deterministic LLM output.
   - Real OpenAI API execution is verified in manual/staging environments when configured with a valid `OPENAI_API_KEY`.

2. **Root Vitest Configuration & Workspaces (`vitest.config.js`):**
   - The root `vitest.config.js` still contains the obsolete `environmentMatchGlobs` setting (removed in Vitest 4+). Running `npm test` without `-c client/vitest.config.js` causes 3 client test files lacking the `/** @vitest-environment jsdom */` pragma to execute in `node` and fail.
   - Future DX milestone should modernize the root config into Vitest workspace projects (`test.projects`) or add file-level `@vitest-environment jsdom` pragmas to all client test files.

3. **Sub-package Scripts & Client Timeouts:**
   - Neither `client/package.json` nor `server/package.json` specifies a local `"test"` script.
   - `client/vitest.config.js` defaults to a 5000ms `testTimeout`. When running simultaneously against high-load multi-threaded MongoDB Memory Server runs, tests can experience CPU contention timeouts. A future update should set `testTimeout: 15000` in `client/vitest.config.js`.

4. **Server-Side AI Caching:**
   - AI insight results are computed on-demand for the requested date window. No cross-request caching layer exists in MongoDB for AI outputs. Changing between date ranges generates a new insight request.

5. **Client-Side Category Input UI:**
   - The server enforces bounds (1..15 categories, 50 chars each, unique). The frontend UI currently provides predefined options; if a custom category builder UI is added in the future, client-side input limiters should match these server rules.
