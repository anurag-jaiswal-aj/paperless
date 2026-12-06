# M61.2.1 — SSRF Connection Security Verification

- **Fresh Validation & IP Pinning:** Every `dispatchWebhookRequest` call runs `validateWebhookUrl(url)` + `resolveAndValidateHost(parsed.hostname, lookupFn)` and pins the validated `{ address, family }` via custom `lookup` on `https.request`, preserving `servername: parsed.hostname` (SNI), `rejectUnauthorized: true`, and `Host: parsed.host`.
- **Redirects & IP Blocklists:** `3xx` redirects are never followed; IPv4, IPv6, and IPv4-mapped IPv6 (`::ffff:...`) private/loopback/link-local/metadata ranges are blocked.
- **Deferred CRUD DNS:** `createWebhook`/`updateWebhook` validate URL syntax and literal IPs; because no outbound request occurs at CRUD time and dispatch always performs fresh DNS resolution + IP pinning, no SSRF bypass exists.
