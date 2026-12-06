# M61.2 — SSRF Threat Model and Mitigations

- **`server/src/utils/ssrfGuard.js`:**
  - `validateWebhookUrl`: Enforces `https://` only, port 443, no embedded credentials, no `localhost`/`.local`/`.internal` hostnames, and strips IPv6 brackets before `net.isIP()`.
  - `isPublicIp`: Blocks loopback, private, CGNAT, link-local (`169.254.0.0/16`), multicast, reserved IPv4/IPv6, and IPv4-mapped IPv6 (`::ffff:0:0/96`).
  - `resolveAndValidateHost`: Resolves `{ all: true, verbatim: true }`, validates every returned IP, and binds the validated IP to `https.request` via custom `lookup` while preserving `servername` (SNI) and `Host`.
  - Redirects are not followed (`3xx` treated as non-2xx).
