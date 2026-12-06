# MongoDB Transaction Topology Assessment

## 1. Test Topology Analysis

An essential requirement of M9.1 is to establish honestly whether the MongoDB test suite executes against a standalone MongoDB instance or a replica set.

### 1.1 Test Fixture Setup
In `server/src/controllers/formController.test.js`:
- Line 11: `import { startReplSet, stopReplSet } from '../testUtils/replSetHelper.js';`
- Line 38–41:
  ```js
  beforeAll(async () => {
    mongoServer = await startReplSet();
    process.env.JWT_SECRET = 'testsecret';
  });
  ```
- In `server/src/testUtils/replSetHelper.js`:
  ```js
  export const startReplSet = async (extraModels = []) => {
    const replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' }
    });
    await mongoose.connect(replSet.getUri());
    ...
  ```

### 1.2 Topology Finding
- **Topology Type**: Single-node MongoDB Replica Set (`MongoMemoryReplSet` with `count: 1` and WiredTiger storage engine).
- **Driver SDAM Topology**: `ReplicaSetWithPrimary`.
- **Verdict on Topology**: The tests execute against an **actual live replica set**, not a standalone mongod and not a simulated mock driver.

## 2. Transaction Pre-condition Enforcement (`withRequiredTransaction`)

In `server/src/utils/dbTransaction.js`:
- `assertTransactionsSupported()` inspects `conn?.client?.topology?.description?.type`.
- If the topology is NOT `ReplicaSetWithPrimary` or `Sharded`, it immediately throws `ReplicaSetRequiredError` (HTTP 503).
- It never falls back to running non-transactionally.
- In `duplicateForm`:
  ```js
  const result = await withRequiredTransaction(async (session) => { ... }, { partitionKey: req.params.id });
  ```
- Partition key validation enforces that `partitionKey` is non-empty and non-null, preventing missing partition locks.

## 3. Operational Invariants

1. **ACID Semantics**: Both `Form.create([formDoc], { session })` and `Question.insertMany(duplicatedQuestions, { session })` are bound to the transaction session.
2. **Read Isolation**: Question retrieval for the source form uses `.session(session)`.
3. **Fail-Closed Behavior**: If running on standalone MongoDB, `duplicateForm` fails immediately with `503 Service Unavailable`, preventing silent split-brain or dirty partial writes.
