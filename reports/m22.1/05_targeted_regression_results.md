# M22.1 Targeted Regression Results

Command:
`for i in $(seq 1 10); do npx vitest run --project server server/src/controllers/quiescenceDisconnectDrain.test.js >/dev/null 2>&1 || { echo "Run $i FAILED"; exit 1; }; echo "Run $i PASSED"; done`

- **Result:** 10/10 consecutive runs **PASSED** (11/11 tests per run, exit code `0`).
