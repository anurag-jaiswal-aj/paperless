# Redaction Guide (K.14.1.9.7)

- **Redact:** MongoDB URIs, passwords, tokens, private hostnames/IPs, cloud credentials, user IDs, `ownerId`, and raw journal payloads.
- **Preserve:** Member counts, member health/states, voting config, server version, transaction settings, index names/options, status/eligibility counts, `fenceEpoch`, `txFenceSeq`, commit SHAs, and backup timestamps.
- Retain the unredacted original command outputs in your approved internal audit store.
