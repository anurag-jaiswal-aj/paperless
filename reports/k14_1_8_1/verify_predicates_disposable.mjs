import { createRequire } from 'node:module';
const require = createRequire('/Users/anurag/Developer/paperless/server/package.json');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongodb');

const mongod = await MongoMemoryServer.create();
const uri = mongod.getUri();
const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db('k14_1_8_1_audit');
  const buildInfo = await db.command({ buildInfo: 1 });
  console.log('MongoDB Version:', buildInfo.version);

  const now = new Date();
  const expiredDate = new Date(now.getTime() - 24 * 3600 * 1000);
  const futureDate = new Date(now.getTime() + 7 * 24 * 3600 * 1000);

  const baseFixtures = [
    { _id: 'F01', status: 'COMMITTED', vacuumAt: expiredDate },
    { _id: 'F02', status: 'COMMITTED', vacuumAt: futureDate },
    { _id: 'F03', status: 'COMMITTED', vacuumAt: now },
    { _id: 'F04', status: 'COMMITTED', vacuumAt: null },
    { _id: 'F05', status: 'COMMITTED' }, // Missing
    { _id: 'F06', status: 'COMMITTED', vacuumAt: '2026-01-01T00:00:00Z' },
    { _id: 'F07', status: 'COMMITTED', vacuumAt: 1700000000000 },
    { _id: 'F08', status: 'COMMITTED', vacuumAt: true },
    { _id: 'F09', status: 'COMMITTED', vacuumAt: { date: '2026-01-01' } },
    { _id: 'F10', status: 'COMMITTED', vacuumAt: [] },
    { _id: 'F11', status: 'COMMITTED', vacuumAt: [expiredDate] },
    { _id: 'F12', status: 'COMMITTED', vacuumAt: ['not-a-date'] },
    { _id: 'F13', status: 'COMPENSATED', vacuumAt: expiredDate },
    { _id: 'F14', status: 'ABANDONED', vacuumAt: expiredDate },
    { _id: 'F15', status: 'AMBIGUOUS', vacuumAt: expiredDate },
    { _id: 'F16', status: 'DISPATCHED', vacuumAt: expiredDate },
    { _id: 'F17', status: 'CONFIRMED', vacuumAt: expiredDate },
    { _id: 'F18', status: 'COMMITTED', vacuumAt: null, note: 'unrelated-meta' },
    { _id: 'F19', status: 'COMMITTED', note: 'unrelated-meta-missing' }
  ];

  const predicates = [
    { name: 'P1_ne_null', filter: { status: 'COMMITTED', vacuumAt: { $ne: null } } },
    { name: 'P2_type_date', filter: { status: 'COMMITTED', vacuumAt: { $type: 'date' } } },
    { name: 'P3_type_date_ne_null', filter: { status: 'COMMITTED', vacuumAt: { $type: 'date', $ne: null } } },
    { name: 'P4_exists_true_ne_null', filter: { status: 'COMMITTED', vacuumAt: { $exists: true, $ne: null } } }
  ];

  for (const p of predicates) {
    const col = db.collection(`test_${p.name}`);
    await col.drop().catch(() => {});
    await col.insertMany(baseFixtures.map((d) => ({ ...d })));
    const matched = (await col.find(p.filter).project({ _id: 1 }).toArray()).map((d) => d._id);
    const res1 = await col.updateMany(p.filter, { $set: { vacuumAt: null } });
    const res2 = await col.updateMany(p.filter, { $set: { vacuumAt: null } });
    console.log(JSON.stringify({
      predicate: p.name,
      matchedCount: matched.length,
      matchedIds: matched,
      run1Modified: res1.modifiedCount,
      run2Matched: res2.matchedCount,
      run2Modified: res2.modifiedCount
    }));
  }

  // TTL index test on separate collection
  const ttlCol = db.collection('test_ttl_index');
  await ttlCol.drop().catch(() => {});
  await ttlCol.createIndex({ vacuumAt: 1 }, { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 });
  const indexes = await ttlCol.indexes();
  console.log('TTL_INDEX_CREATED:', JSON.stringify(indexes.find((i) => i.name === 'idx_storage_journal_ttl_vacuum')));
} finally {
  await client.close();
  await mongod.stop();
}
