# 01 — Evidence Automation Matrix (K.14.1.9.12)

**Categories:**  
- **A:** Collectible from local project files  
- **B:** Collectible automatically with existing authorized infra access  
- **C:** Requires a separately authorized read-only production connection  
- **D:** Requires an operator-provided artifact or backup/restore exercise

| # | Evidence Category | Class | Access Requirement | Can Antigravity Automate? |
|---|---|---|---|---|
| 1 | Production MongoDB version | **C** | Read-only prod MongoDB | Yes, once read-only `MONGO_URI` is authorized |
| 2 | Replica-set health & member count | **C** | Read-only prod MongoDB / DBA `rs.status()` | Yes (with `clusterMonitor` or DBA export) |
| 3 | Transaction configuration | **C** | DBA `getParameter` / `serverStatus` | Yes (with DBA export) |
| 4 | `storage_operations` counts | **C** | Read-only prod MongoDB (`find`) | Yes, once read-only `MONGO_URI` is authorized |
| 5 | Historical `COMMITTED` counts | **C** | Read-only prod MongoDB (`find`) | Yes, once read-only `MONGO_URI` is authorized |
| 6 | TTL index definition | **C** | Read-only prod MongoDB (`listIndexes`) | Yes, once read-only `MONGO_URI` is authorized |
| 7 | Migration ledger & indexes | **C** | Read-only prod MongoDB (`find`, `listIndexes`) | Yes, once read-only `MONGO_URI` is authorized |
| 8 | Migration lease state | **C** | Read-only prod MongoDB (`find`) | Yes, once read-only `MONGO_URI` is authorized |
| 9 | Running application instances | **D** | Prod orchestrator / deployment inventory | Only if read-only deploy API/CLI is provided |
| 10 | Running worker instances | **D** | Prod orchestrator / deployment inventory | Only if read-only deploy API/CLI is provided |
| 11 | `K.14.1.7+` compatibility | **D** | Deployed image/SHA vs. `2e30fe4` | Automated once instance list is supplied |
| 12 | Backup existence & scope | **D** | Backup system / ops ticket | No (requires ops/backup record) |
| 13 | Backup integrity | **D** | Backup verification log | No (requires ops/backup record) |
| 14 | Restore verification | **D** | DR / restore test record | No (requires actual restore exercise/record) |
| 15 | Timestamps & provenance | **A / C** | Local clock + operator attestation | Automated during JSON assembly & validation |
