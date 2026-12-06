# M33 Integrated Runtime Contract

## Path & Lifecycle Table

| Path | Purpose | Owner | Writable / RO | Persistent / Temporary | Creating Component | Cleanup Responsibility |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/` (root filesystem) | Container OS & binaries | `root` (`10001:10001` runtime) | **Read-Only** (`read_only: true`) | Image layer | Docker image (`backup/Dockerfile`) | N/A |
| `/backup/scripts/` | `backup.mjs`, `restore.mjs` | `10001:10001` | **Read-Only** | Image layer | `backup/Dockerfile` | N/A |
| `/backup/spool` (`BACKUP_DIR`) | Persistent backup artifact root | `10001:10001` | **Writable** | **Persistent** (`backup_spool` volume) | Docker Compose volume | Operator retention |
| `/backup/spool/backup-<ts>-<uuid8>` | Per-run backup artifact dir | `10001:10001` | **Writable** | **Persistent** | `backup.mjs` (when `BACKUP_DIR` is empty) | Operator retention |
| `/tmp` | Temporary working storage | `10001:10001` | **Writable** (`tmpfs`, `1777`, `128M`) | **Temporary** | Docker Compose `tmpfs` | Kernel / container exit |
| `/tmp/mc-config/paperless-mc-<uuid>` | Per-invocation `mc` config dir (`0700`) | `10001:10001` | **Writable** | **Temporary** | `backup.mjs` / `restore.mjs` | `finally` block (`fs.rm`) |

## Consistency Verification

- `docker-compose.yml` sets `read_only: true`, `user: "10001:10001"`, `BACKUP_DIR=/backup/spool`, `MC_CONFIG_DIR=/tmp/mc-config`, `tmpfs: /tmp:mode=1777,size=128M`, and `backup_spool:/backup/spool`.
- `backup.mjs` and `restore.mjs` both use `MC_CONFIG_DIR` (falling back to `os.tmpdir()`) to create isolated `0o700` per-invocation directories passed via `--config-dir` and `MC_CONFIG_DIR` env, and clean up only their own directory in `finally`.
- `backup.mjs` creates a unique subdirectory when `BACKUP_DIR` is an existing empty directory (such as `/backup/spool`), and rejects non-empty existing directories with `DESTINATION_EXISTS`.
- `restore.mjs` validates `--target-dir` (or `BACKUP_DIR` fallback) exists, is a directory, and is non-empty, and verifies `manifest.json` SHA-256 checksums before running `mongorestore --drop` or `mc mirror`.
