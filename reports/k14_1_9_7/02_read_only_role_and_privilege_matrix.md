# 02 — Read-Only Role and Privilege Matrix

**Phase:** K.14.1.9.7  
**Role Proposal (For DBA Review Only):** `storageJournalPreflightReadOnly` (`find`, `listIndexes`, `collStats` on `StorageJournal` / `storage_operations`; `listCollections` on `<target_db>`). Zero write/DDL/admin/cluster privileges. `rs.status()`, `rs.conf()`, `getParameter`, and `serverStatus` are obtained via DBA-captured sanitized outputs.
