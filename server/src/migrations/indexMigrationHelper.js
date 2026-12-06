import { MigrationError, MIGRATION_ERROR_CODES } from './migrationErrors.js';

function keysEqual(a, b) {
  const entriesA = Object.entries(a || {});
  const entriesB = Object.entries(b || {});
  if (entriesA.length !== entriesB.length) return false;
  return entriesA.every(([k, v], idx) => entriesB[idx][0] === k && entriesB[idx][1] === v);
}

function stableJson(val) {
  if (val === undefined) return undefined;
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(stableJson).join(',')}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(val[k])}`).join(',')}}`;
}

function optionsMatch(existing, expected) {
  if (Boolean(existing.unique) !== Boolean(expected.unique)) return false;
  if (Boolean(existing.sparse) !== Boolean(expected.sparse)) return false;
  if ((existing.expireAfterSeconds ?? undefined) !== (expected.expireAfterSeconds ?? undefined)) {
    return false;
  }
  if (
    stableJson(existing.partialFilterExpression) !== stableJson(expected.partialFilterExpression)
  ) {
    return false;
  }
  return true;
}

async function checkDuplicates({ collection, collectionName, keys, options }) {
  const fieldNames = Object.keys(keys);
  const matchStage = options.partialFilterExpression
    ? { ...options.partialFilterExpression }
    : options.sparse
      ? Object.fromEntries(fieldNames.map((f) => [f, { $exists: true, $ne: null }]))
      : {};

  const groupId = Object.fromEntries(fieldNames.map((f) => [f, `$${f}`]));
  const pipeline = [];
  if (Object.keys(matchStage).length > 0) {
    pipeline.push({ $match: matchStage });
  }
  pipeline.push({ $group: { _id: groupId, count: { $sum: 1 } } });
  pipeline.push({ $match: { count: { $gt: 1 } } });
  pipeline.push({ $limit: 1 });

  const duplicates = await collection.aggregate(pipeline).toArray();
  if (duplicates.length > 0) {
    throw new MigrationError(
      `Cannot create unique index '${options.name || fieldNames.join('_')}' on '${collectionName}': duplicate key values exist`,
      { code: MIGRATION_ERROR_CODES.EXECUTION_FAILED, exitCode: 7 }
    );
  }
}

/**
 * Idempotently ensures a MongoDB index exists with exact keys and options.
 * Performs duplicate-data preflight for unique indexes and fails closed on conflicts.
 */
export async function ensureCollectionIndex({ db, collectionName, keys, options = {} }) {
  const existingCols = await db
    .listCollections({ name: collectionName }, { nameOnly: true })
    .toArray();
  if (existingCols.length === 0) {
    await db.createCollection(collectionName);
  }

  const collection = db.collection(collectionName);
  const existingIndexes = await collection.indexes();

  for (const idx of existingIndexes) {
    if (keysEqual(idx.key, keys) && optionsMatch(idx, options)) {
      return { status: 'already_exists', name: idx.name };
    }
    if (options.name && idx.name === options.name) {
      throw new MigrationError(
        `Conflicting index '${options.name}' already exists on '${collectionName}' with different keys or options`,
        { code: MIGRATION_ERROR_CODES.EXECUTION_FAILED, exitCode: 7 }
      );
    }
  }

  if (options.unique) {
    await checkDuplicates({ collection, collectionName, keys, options });
  }

  const createdName = await collection.createIndex(keys, options);
  return { status: 'created', name: createdName };
}
