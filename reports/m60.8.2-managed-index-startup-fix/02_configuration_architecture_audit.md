# M60.8.2 — Configuration Architecture Audit

- `indexManagementMode` is an application-level setting consumed by `resolveIndexManagementMode()` in `connectDB()`, which translates `managed` into `{ autoIndex: false }` for Mongoose.
