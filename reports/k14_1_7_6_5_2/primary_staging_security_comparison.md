# Primary vs Staging Security Comparison (`services.server`)

| Setting | Primary (`docker-compose.yml`) | Staging (`docker-compose.staging.yml`) |
|---|---|---|
| `user` | `"1000:1000"` | `"1000:1000"` |
| `security_opt` | `no-new-privileges:true` | `no-new-privileges:true` |
| `cap_drop` | `ALL` | `ALL` |
| `read_only` | `true` | `true` |
| `tmpfs` | `/tmp:mode=1777,size=768M` | `/tmp:mode=1777,size=768M` |
| `mem_limit` | `1024m` / `1024M` | `1024m` / `1024M` |
| `NODE_OPTIONS` | `--max-old-space-size=256` | `--max-old-space-size=256` |
