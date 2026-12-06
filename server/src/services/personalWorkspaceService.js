import Workspace from '../models/workspace.js';
import WorkspaceMembership from '../models/workspaceMembership.js';

export async function ensurePersonalWorkspaceForUser(user, { session = null } = {}) {
  const userId = user?._id || user?.id;
  if (!userId) {
    throw new Error('User ID is required to provision personal workspace');
  }

  const findWorkspaceQuery = Workspace.findOne({ isPersonal: true, personalOwnerId: userId });
  if (session) findWorkspaceQuery.session(session);
  let workspace = await findWorkspaceQuery;

  if (!workspace) {
    const workspaceName = user.name ? `${user.name}'s Workspace` : 'Personal Workspace';
    try {
      const [created] = await Workspace.create(
        [
          {
            name: workspaceName.slice(0, 100),
            isPersonal: true,
            personalOwnerId: userId,
            createdBy: userId
          }
        ],
        session ? { session } : {}
      );
      workspace = created;
    } catch (err) {
      if (err?.code === 11000) {
        const retryQuery = Workspace.findOne({ isPersonal: true, personalOwnerId: userId });
        if (session) retryQuery.session(session);
        workspace = await retryQuery;
      } else {
        throw err;
      }
    }
  }

  const findMembershipQuery = WorkspaceMembership.findOne({
    workspaceId: workspace._id,
    userId
  });
  if (session) findMembershipQuery.session(session);
  let membership = await findMembershipQuery;

  if (!membership) {
    try {
      const [createdMembership] = await WorkspaceMembership.create(
        [
          {
            workspaceId: workspace._id,
            userId,
            role: 'owner',
            status: 'active',
            joinedAt: new Date()
          }
        ],
        session ? { session } : {}
      );
      membership = createdMembership;
    } catch (err) {
      if (err?.code === 11000) {
        const retryMembershipQuery = WorkspaceMembership.findOne({
          workspaceId: workspace._id,
          userId
        });
        if (session) retryMembershipQuery.session(session);
        membership = await retryMembershipQuery;
      } else {
        throw err;
      }
    }
  } else if (membership.status !== 'active' || membership.role !== 'owner') {
    membership.status = 'active';
    membership.role = 'owner';
    await membership.save(session ? { session } : {});
  }

  return { workspace, membership };
}
