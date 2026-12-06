# M35 Restore Test Results

- **Command:** `npx vitest run --project server server/src/services/restoreTooling.test.js`
- **Exit Code:** `0`
- **Result:** `1/1` file passed, `20/20` tests passed (`0` skipped).
- **Coverage:** Symlinked restore root, symlinked `manifest.json`, symlinked nested artifact, broken symlink, parent-directory symlink redirection, path traversal, NUL-byte rejection, `--confirm-restore=YES`, explicit target URI/bucket, and SHA-256 verification before mocked destructive commands.
