# M6.2 — Remaining Limitations

- Synchronous JavaScript `RegExp` execution has no hard per-match timeout; however, disallowing quantified groups, adjacent quantifiers, lookarounds, backreferences, and patterns `> 256` chars eliminates exponential backtracking in the supported subset.
- Quantified groups such as `(abc)+` are not supported in `pattern` rules.
