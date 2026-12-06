# 03. Backend Error Code Verification

Fixed `catch (uploadOrDbError)` in `server/src/controllers/responseController.js` to forward `uploadOrDbError.code` on `403`/`409` responses, and verified `FORM_NOT_YET_OPEN`, `FORM_SCHEDULE_CLOSED`, and `FORM_MAX_RESPONSES_REACHED` in `responseController.test.js` (148/148 passed).
