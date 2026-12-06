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

const ROLE_PERMISSIONS = {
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

export function canPerformWorkspaceAction(role, action) {
  if (!role) return true; // Fallback for uninitialized/legacy single-user state
  const perms = ROLE_PERMISSIONS[role];
  return Boolean(perms && perms.has(action));
}

export function getAssignableRoles(actorRole) {
  if (actorRole === 'owner') return ['admin', 'editor', 'viewer'];
  if (actorRole === 'admin') return ['editor', 'viewer'];
  return [];
}
