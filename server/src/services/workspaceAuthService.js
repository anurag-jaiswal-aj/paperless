import Workspace from '../models/workspace.js';
import WorkspaceMembership from '../models/workspaceMembership.js';

export const WORKSPACE_ACTIONS = {
  VIEW_RESOURCES: 'view_resources',
  CREATE_FORM: 'create_form',
  EDIT_FORM: 'edit_form',
  PUBLISH_FORM: 'publish_form',
  DELETE_FORM: 'delete_form',
  VIEW_RESPONSES: 'view_responses',
  MANAGE_WEBHOOKS: 'manage_webhooks',
  MANAGE_MEMBERS: 'manage_members',
  UPDATE_SETTINGS: 'update_settings',
  TRANSFER_OWNERSHIP: 'transfer_ownership',
  DELETE_WORKSPACE: 'delete_workspace'
};

export const ROLE_PERMISSIONS = {
  owner: new Set(Object.values(WORKSPACE_ACTIONS)),
  admin: new Set([
    WORKSPACE_ACTIONS.VIEW_RESOURCES,
    WORKSPACE_ACTIONS.CREATE_FORM,
    WORKSPACE_ACTIONS.EDIT_FORM,
    WORKSPACE_ACTIONS.PUBLISH_FORM,
    WORKSPACE_ACTIONS.DELETE_FORM,
    WORKSPACE_ACTIONS.VIEW_RESPONSES,
    WORKSPACE_ACTIONS.MANAGE_WEBHOOKS,
    WORKSPACE_ACTIONS.MANAGE_MEMBERS,
    WORKSPACE_ACTIONS.UPDATE_SETTINGS
  ]),
  editor: new Set([
    WORKSPACE_ACTIONS.VIEW_RESOURCES,
    WORKSPACE_ACTIONS.CREATE_FORM,
    WORKSPACE_ACTIONS.EDIT_FORM,
    WORKSPACE_ACTIONS.PUBLISH_FORM,
    WORKSPACE_ACTIONS.VIEW_RESPONSES
  ]),
  viewer: new Set([WORKSPACE_ACTIONS.VIEW_RESOURCES, WORKSPACE_ACTIONS.VIEW_RESPONSES])
};

export function isRoleAllowed(role, action) {
  const perms = ROLE_PERMISSIONS[role];
  return Boolean(perms && perms.has(action));
}

export async function authorizeWorkspaceAction(
  workspaceId,
  userId,
  action,
  { session = null } = {}
) {
  if (!workspaceId || !userId) {
    return { authorized: false, statusCode: 403, message: 'Workspace authorization required' };
  }

  const query = WorkspaceMembership.findOne({
    workspaceId,
    userId,
    status: 'active'
  });
  if (session) query.session(session);
  const membership = await query;

  if (!membership) {
    return {
      authorized: false,
      statusCode: 403,
      message: 'Not a member of this workspace'
    };
  }

  if (!isRoleAllowed(membership.role, action)) {
    return {
      authorized: false,
      statusCode: 403,
      message: `Role '${membership.role}' is not authorized for action '${action}'`
    };
  }

  return {
    authorized: true,
    statusCode: 200,
    workspaceId,
    membership,
    role: membership.role
  };
}

export async function resolveWorkspaceForForm(form, userId, action, { session = null } = {}) {
  if (!form) {
    return { authorized: false, statusCode: 404, message: 'Form not found' };
  }
  if (form.workspaceId) {
    return authorizeWorkspaceAction(form.workspaceId, userId, action, { session });
  }
  if (form.ownerId && form.ownerId.toString() === String(userId)) {
    return {
      authorized: true,
      statusCode: 200,
      workspaceId: null,
      role: 'owner'
    };
  }
  return {
    authorized: false,
    statusCode: 403,
    message: 'Not authorized to access this form'
  };
}

export async function resolvePersonalWorkspaceId(userId, { session = null } = {}) {
  if (!userId || typeof Workspace?.findOne !== 'function') return null;
  const query = Workspace.findOne({ isPersonal: true, personalOwnerId: userId });
  if (session && typeof query?.session === 'function') query.session(session);
  const ws = await query;
  return ws?._id || null;
}
