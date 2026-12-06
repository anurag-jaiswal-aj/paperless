# Test and Validation Evidence

- `git diff --check` -> Exit Code `0`.
- `npm run lint` -> Exit Code `0` (0 errors, 0 warnings).
- `docker compose -f docker-compose.yml config --quiet` -> Exit Code `0`.
- `docker compose -f docker-compose.staging.yml config --quiet` -> Exit Code `0`.
- Targeted 21-file Vitest battery (from K.14.1.7.6.5.2): `434/435` parallel (`84.85s`) + `11/11` isolated `quiescenceDisconnectDrain.test.js` (`9.08s`); `uploadAdmissionService.test.js`: `20/20`.
- Broader 97-file Vitest suite: `82 passed | 15 failed` files (`2,091 passed | 50 failed` tests).
