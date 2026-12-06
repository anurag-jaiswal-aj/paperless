# 05. Duplication Settings Semantics

`duplicateForm` (`formController.js`) copies `settings` (`confirmationTitle`, `confirmationMessage`, `closedMessage`, `maxResponses`, `opensAt`, `closesAt`, `notifyOnSubmission`) to a new `draft` at `version: 0`, without copying responses, reservations, or `activeSubmissions`. Verified in `formController.test.js` (82/82 passed).
