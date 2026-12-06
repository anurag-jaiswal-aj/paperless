# 01. Stale-Response Regression

Added deterministic deferred-promise test `M11.2: prevents stale fetchResponses responses from overwriting newer page results` in `client/src/pages/Responses.test.jsx`:
- Triggers two overlapping `Next` pagination requests.
- Resolves the newer request first (`Newer response answer`) and the older request second (`Stale response answer`).
- Asserts `Newer response answer` remains rendered and `Stale response answer` is absent, with zero arbitrary sleeps.
