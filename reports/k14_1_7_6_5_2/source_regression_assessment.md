# Source Regression Assessment

- **K.14.1.7.6.5.2 Regressions:** **0**. None of the 41 `SOURCE_REGRESSION` failures in the broader suite are caused by `uploadAdmissionService.js`, `docker-compose.staging.yml`, or `docs/deployment/resource-requirements.md`. They are pre-existing historical failures in `quiescence*` (`RECOVERY_REQUIRED` state), `storageJournal*` (`500` vs `201`), `schemaIndexes.test.js` (mock call count), and `TS-E2E-SJ-01` (`vacuumAt`).
