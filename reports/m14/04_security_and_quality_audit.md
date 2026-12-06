# 04. Security and Quality Audit

- **Security:** Owner authorization (`403`), uniform `404` for non-published forms, public `getForm` allowlist sanitization, NoSQL/ReDoS/null-byte defenses, `AIService.js` JSON+backtick prompt boundary, and `downloadResponseFile` MIME allowlist are all in place.
- **Quality & Test State:**
  - Client product suite (`-c client/vitest.config.js client/src/`): **14/14 files, 158/158 passed**.
  - Backend product controller suites (`formController` 82/82, `responseController` 148/148): **230/230 passed**.
  - Root `npm test` remains broken on 3 client files (removed `environmentMatchGlobs`) and 14 drifting legacy infra/quiescence suites; no `.github/workflows/` CI exists.
