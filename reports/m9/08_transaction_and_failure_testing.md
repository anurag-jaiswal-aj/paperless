# M9 — Transaction and Failure Testing

- Verified in `formController.test.js` (`rolls back duplicated form when Question.insertMany fails`): injecting a failure in `Question.insertMany` aborts the transaction and leaves `Form.countDocuments` unchanged.
- Topology: MongoMemoryServer (not a production MongoDB cluster).
