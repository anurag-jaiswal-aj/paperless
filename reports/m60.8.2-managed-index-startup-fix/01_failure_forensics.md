# M60.8.2 — Failure Forensics

- `connectDB()` in `server/src/server.js` spread `...options` into `connectionOptions`, leaking `indexManagementMode` into `mongoose.connect(mongoUri, connectionOptions)` and causing `MongoParseError: option indexmanagementmode is not supported`.
