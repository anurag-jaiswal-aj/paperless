# M60.8.2 — Mongoose Connection Fix

- Updated `server/src/server.js` (`connectDB`): destructured `const { indexManagementMode: _indexManagementMode, ...mongooseOptions } = options;` so `indexManagementMode` is never passed to `mongoose.connect()`, while preserving `autoIndex: false` in `managed` mode.
