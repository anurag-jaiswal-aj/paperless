# M60.6.8 — Root Cause Analysis

## Confirmed Root Cause
`server/Dockerfile` (multi-stage build) copies the entire `./server` context into the `builder` stage (`COPY . .`), which includes `server/migrations` and `server/scripts`. However, the final runtime stage (lines 9–11) only copies:
- `/app/package*.json`
- `/app/node_modules`
- `/app/src`

Because `/app/migrations` is omitted from the final stage, the startup schema compatibility gate fails immediately with:
`FATAL: Schema compatibility gate failed: Failed to read migrations directory /app/migrations: ENOENT: no such file or directory, scandir '/app/migrations'`
