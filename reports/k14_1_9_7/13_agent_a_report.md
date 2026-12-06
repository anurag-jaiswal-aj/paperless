# 13 — Agent A Report: MongoDB Least-Privilege Role Design

**Phase:** K.14.1.9.7  
Proposed role `storageJournalPreflightReadOnly` grants `find`, `listIndexes`, `collStats` on `StorageJournal` / `storage_operations` and `listCollections` on `<target_db>`, with zero write/DDL/cluster privileges.
