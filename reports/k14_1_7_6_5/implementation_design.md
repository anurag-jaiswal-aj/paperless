# Implementation Design — Phase 2D.1K.14.1.7.6.5

## 1. Smallest Safe Change Set
1. **`server/src/services/uploadAdmissionService.js`**:
   - Set `UPLOAD_ADMISSION_BOUNDS.MAX_ACTIVE = 10` (matching `DEFAULT_ACTIVE: 10`).
   - Add `parseStrictBoundedInt(val, min, max, defaultVal, name)` to fail fast at startup on empty, whitespace, non-numeric, fractional, or out-of-bounds `UPLOAD_ADMISSION_MAX_CONCURRENT` / `options.maxActive`.
   - Keep `parseBoundedInt` for `maxQueue` (`[0, 500]`, default `50`) and `defaultTimeoutMs` (`[1000, 300000]`, default `30000`).
2. **`server/src/services/uploadAdmissionService.test.js`**:
   - Update `MAX_ACTIVE` assertion to `10`.
   - Add fail-fast initialization tests for `UPLOAD_ADMISSION_MAX_CONCURRENT` and `options.maxActive` covering `10`, `11`, `50`, `0`, `-1`, `5.5`, `'10abc'`, `'abc'`, `''`, `'   '`, `null`, and huge integers.
3. **`docker-compose.staging.yml`**:
   - Align `services.server` with `docker-compose.yml`: `1024M`/`1024m` memory limit, `256M` reservation, `read_only: true`, `/tmp:mode=1777,size=768M`, `NODE_OPTIONS=--max-old-space-size=256`, and `UPLOAD_ADMISSION_*` env vars.
4. **`docs/deployment/resource-requirements.md`**:
   - Document server container limits, tmpfs bounds, corrected memory model, qualified 4 GB host planning target, and safe read-only operator verification commands.
