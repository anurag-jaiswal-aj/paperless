# M60.2.1 — Secret Provisioning Procedure (Not Executed)

Once explicitly authorized by the operator:

```bash
# 1. Generate 256-bit hex secret in memory and update .env.staging without printing it,
#    preserving 600 permissions and all existing entries (removing any prior duplicate key).
node -e '
  const fs = require("node:fs");
  const crypto = require("node:crypto");
  const secret = crypto.randomBytes(32).toString("hex");
  const lines = fs.readFileSync(".env.staging", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.length > 0 && !l.startsWith("PAPERLESS_INGRESS_SECRET="));
  lines.push("PAPERLESS_INGRESS_SECRET=" + secret);
  fs.writeFileSync(".env.staging", lines.join("\n") + "\n", { mode: 0o600 });
  fs.chmodSync(".env.staging", 0o600);
'

# 2. Verify presence, non-emptiness, permissions, and Compose interpolation without printing the secret
test "$(grep -c '^PAPERLESS_INGRESS_SECRET=.\+' .env.staging)" -eq 1
stat -f '%Lp' .env.staging   # expect 600
docker compose --env-file .env.staging ps -a
```
