# M60.6.20 — Security and Test Design

- Added tests in `server/src/services/backupTooling.test.js`:
  - `refuses to overwrite an existing backup-id directory under the spool root` (`DESTINATION_EXISTS`, existing file preserved).
  - `allocates a new isolated subdirectory when spool root contains an existing incomplete directory` (succeeds without touching the incident directory).
