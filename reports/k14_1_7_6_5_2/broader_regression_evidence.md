# Broader Regression Evidence

Full `npx vitest run` (97 files, 2,141 tests, 281.64s): `82 passed | 15 failed` files (`2,091 passed | 50 failed` tests).
All 50 failures are classified into `41` pre-existing historical `SOURCE_REGRESSION` (unrelated to K.14.1.7.6.5.2), `4` `PARALLEL_CONTENTION` (passed in isolation), and `5` `ENVIRONMENTAL_DEPENDENCY` (`ReplicaSetRequiredError`).
