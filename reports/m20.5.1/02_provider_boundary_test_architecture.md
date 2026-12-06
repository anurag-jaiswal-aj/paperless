# 02 — Provider-Boundary Test Architecture

All three upload suites spy on `s3Provider` (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`, `headObject`) instead of `storageService`, exercising real `StorageService`, real `StorageJournal` persistence/CAS transitions, and `MongoMemoryReplSet` transactions.
