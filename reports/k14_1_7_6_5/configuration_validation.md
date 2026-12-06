# Configuration Validation

- **Source File:** `server/src/services/uploadAdmissionService.js` (`parseStrictBoundedInt`, lines 153–191)
- **Validated Cases:**
  - `undefined` -> `defaultVal` (10)
  - `null`, `''`, `'   '` -> throws Error
  - Non-numeric (`'abc'`, `'10abc'`) -> throws Error
  - Fractional (`'5.5'`, `5.5`) -> throws Error
  - Out of bounds (`0`, `-1`, `11`, `50`, `999999999999999999999`) -> throws Error
- **Verification:** `npx vitest run server/src/services/uploadAdmissionService.test.js` (18/18 passed).
