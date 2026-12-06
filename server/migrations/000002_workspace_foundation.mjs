import { ensureCollectionIndex } from '../src/migrations/indexMigrationHelper.js';

export default {
  id: '000002_workspace_foundation',
  version: 2,
  name: 'Workspace foundation, personal workspaces, and workspaceId backfill',
  requiresTransaction: false,
  phase: 'expand',
  backwardCompatible: true,
  resumable: true,

  async up({ db }) {
    // 1. Ensure indexes on workspaces, workspacememberships, forms, and webhooks
    await ensureCollectionIndex({
      db,
      collectionName: 'workspaces',
      keys: { personalOwnerId: 1 },
      options: {
        unique: true,
        partialFilterExpression: {
          isPersonal: true,
          personalOwnerId: { $type: 'objectId' }
        }
      }
    });
    await ensureCollectionIndex({
      db,
      collectionName: 'workspaces',
      keys: { createdBy: 1, createdAt: -1 }
    });

    await ensureCollectionIndex({
      db,
      collectionName: 'workspacememberships',
      keys: { workspaceId: 1, userId: 1 },
      options: { unique: true }
    });
    await ensureCollectionIndex({
      db,
      collectionName: 'workspacememberships',
      keys: { userId: 1, status: 1 }
    });
    await ensureCollectionIndex({
      db,
      collectionName: 'workspacememberships',
      keys: { workspaceId: 1, status: 1, role: 1 }
    });

    await ensureCollectionIndex({
      db,
      collectionName: 'forms',
      keys: { workspaceId: 1, createdAt: -1, _id: -1 }
    });
    await ensureCollectionIndex({
      db,
      collectionName: 'webhooks',
      keys: { workspaceId: 1, formId: 1 }
    });

    // 2. Idempotently provision personal workspaces & owner memberships for existing users
    const usersCol = db.collection('users');
    const workspacesCol = db.collection('workspaces');
    const membershipsCol = db.collection('workspacememberships');
    const formsCol = db.collection('forms');
    const webhooksCol = db.collection('webhooks');

    const cursor = usersCol.find({}, { projection: { _id: 1, name: 1 } });
    for await (const user of cursor) {
      const now = new Date();
      const workspaceName = user.name ? `${user.name}'s Workspace`.slice(0, 100) : 'Personal Workspace';

      await workspacesCol.updateOne(
        { isPersonal: true, personalOwnerId: user._id },
        {
          $setOnInsert: {
            name: workspaceName,
            isPersonal: true,
            personalOwnerId: user._id,
            createdBy: user._id,
            createdAt: now,
            updatedAt: now
          }
        },
        { upsert: true }
      );

      const ws = await workspacesCol.findOne({ isPersonal: true, personalOwnerId: user._id });
      if (!ws) continue;

      await membershipsCol.updateOne(
        { workspaceId: ws._id, userId: user._id },
        {
          $setOnInsert: {
            workspaceId: ws._id,
            userId: user._id,
            role: 'owner',
            status: 'active',
            joinedAt: now,
            createdAt: now,
            updatedAt: now
          }
        },
        { upsert: true }
      );

      // 3. Backfill workspaceId on forms and webhooks owned by this user
      await formsCol.updateMany(
        { ownerId: user._id, $or: [{ workspaceId: null }, { workspaceId: { $exists: false } }] },
        { $set: { workspaceId: ws._id } }
      );
      await webhooksCol.updateMany(
        { ownerId: user._id, $or: [{ workspaceId: null }, { workspaceId: { $exists: false } }] },
        { $set: { workspaceId: ws._id } }
      );
    }
  },

  async verify({ db }) {
    const usersCount = await db.collection('users').countDocuments();
    const personalWorkspacesCount = await db
      .collection('workspaces')
      .countDocuments({ isPersonal: true });
    if (personalWorkspacesCount < usersCount) {
      throw new Error(
        `Workspace verification failed: ${personalWorkspacesCount} personal workspaces for ${usersCount} users`
      );
    }
  }
};
