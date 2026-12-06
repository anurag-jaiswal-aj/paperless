# M6.2 — Client/Server Consistency

`server/src/utils/regexSafety.js` and `client/src/utils/regexSafety.js` implement the exact same `MAX_REGEX_PATTERN_LENGTH = 256` and `validateSafeRegexPattern` rules. Both `PublicForm.jsx` and `responseController.js` fail closed on invalid or unsafe patterns.
