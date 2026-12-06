# M6.2 — Regex Threat Assessment

- **Catastrophic Backtracking (ReDoS):** Native JS `RegExp` uses a backtracking engine. Nested quantifiers, quantified groups with overlapping alternatives (`(a|a)+`, `(a|ab)*`), and adjacent quantifiers can cause exponential backtracking on long inputs (`short_text` up to 1,000 chars, `long_text` up to 20,000 chars).
- **Silent Bypass:** Ignoring malformed stored patterns on the client or server silently disables configured validation.
