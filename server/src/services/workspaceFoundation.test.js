import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import Workspace from '../models/workspace.js';
import WorkspaceMembership from '../models/workspaceMembership.js';
import { ensurePersonalWorkspaceForUser } from './personalWorkspaceService.js';
import {
  WORKSPACE_ACTIONS,
  isRoleAllowed,
  authorizeWorkspaceAction,
  resolveWorkspaceForForm
} from './workspaceAuthService.js';

vi.mock('../models/workspace.js');
vi.mock('../models/workspaceMembership.js');

describe('M62.1 Workspace Foundation, Provisioning & Authorization', () => {
  const userId = new mongoose.Types.ObjectId().toString();
  const otherUserId = new mongoose.Types.ObjectId().toString();
  const workspaceId = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces the 4-tier role permission matrix', () => {
    expect(isRoleAllowed('owner', WORKSPACE_ACTIONS.DELETE_WORKSPACE)).toBe(true);
    expect(isRoleAllowed('owner', WORKSPACE_ACTIONS.TRANSFER_OWNERSHIP)).toBe(true);

    expect(isRoleAllowed('admin', WORKSPACE_ACTIONS.MANAGE_WEBHOOKS)).toBe(true);
    expect(isRoleAllowed('admin', WORKSPACE_ACTIONS.DELETE_FORM)).toBe(true);
    expect(isRoleAllowed('admin', WORKSPACE_ACTIONS.DELETE_WORKSPACE)).toBe(false);

    expect(isRoleAllowed('editor', WORKSPACE_ACTIONS.CREATE_FORM)).toBe(true);
    expect(isRoleAllowed('editor', WORKSPACE_ACTIONS.EDIT_FORM)).toBe(true);
    expect(isRoleAllowed('editor', WORKSPACE_ACTIONS.DELETE_FORM)).toBe(false);
    expect(isRoleAllowed('editor', WORKSPACE_ACTIONS.MANAGE_WEBHOOKS)).toBe(false);

    expect(isRoleAllowed('viewer', WORKSPACE_ACTIONS.VIEW_RESOURCES)).toBe(true);
    expect(isRoleAllowed('viewer', WORKSPACE_ACTIONS.VIEW_RESPONSES)).toBe(true);
    expect(isRoleAllowed('viewer', WORKSPACE_ACTIONS.CREATE_FORM)).toBe(false);
    expect(isRoleAllowed('viewer', WORKSPACE_ACTIONS.EDIT_FORM)).toBe(false);
  });

  it('authorizes active workspace members and rejects non-members / insufficient roles', async () => {
    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    const nonMember = await authorizeWorkspaceAction(
      workspaceId,
      otherUserId,
      WORKSPACE_ACTIONS.VIEW_RESOURCES
    );
    expect(nonMember.authorized).toBe(false);
    expect(nonMember.statusCode).toBe(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'viewer', status: 'active' });
    const viewerEdit = await authorizeWorkspaceAction(
      workspaceId,
      userId,
      WORKSPACE_ACTIONS.EDIT_FORM
    );
    expect(viewerEdit.authorized).toBe(false);
    expect(viewerEdit.statusCode).toBe(403);

    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'admin', status: 'active' });
    const adminWebhook = await authorizeWorkspaceAction(
      workspaceId,
      userId,
      WORKSPACE_ACTIONS.MANAGE_WEBHOOKS
    );
    expect(adminWebhook.authorized).toBe(true);
    expect(adminWebhook.role).toBe('admin');
  });

  it('resolves workspace authorization for forms and falls back for legacy forms without workspaceId', async () => {
    WorkspaceMembership.findOne.mockResolvedValueOnce({ role: 'editor', status: 'active' });
    const wsFormRes = await resolveWorkspaceForForm(
      { _id: 'f1', workspaceId, ownerId: { toString: () => otherUserId } },
      userId,
      WORKSPACE_ACTIONS.EDIT_FORM
    );
    expect(wsFormRes.authorized).toBe(true);

    const legacyOwner = await resolveWorkspaceForForm(
      { _id: 'f2', workspaceId: null, ownerId: { toString: () => userId } },
      userId,
      WORKSPACE_ACTIONS.EDIT_FORM
    );
    expect(legacyOwner.authorized).toBe(true);

    const legacyOther = await resolveWorkspaceForForm(
      { _id: 'f3', workspaceId: null, ownerId: { toString: () => userId } },
      otherUserId,
      WORKSPACE_ACTIONS.EDIT_FORM
    );
    expect(legacyOther.authorized).toBe(false);
    expect(legacyOther.statusCode).toBe(403);
  });

  it('provisions personal workspace idempotently and recovers from E11000 race', async () => {
    const wsDoc = { _id: workspaceId, isPersonal: true, personalOwnerId: userId };
    const memDoc = { workspaceId, userId, role: 'owner', status: 'active' };

    Workspace.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(wsDoc);
    Workspace.create.mockRejectedValueOnce({ code: 11000 });
    WorkspaceMembership.findOne.mockResolvedValueOnce(null);
    WorkspaceMembership.create.mockResolvedValueOnce([memDoc]);

    const result = await ensurePersonalWorkspaceForUser({ _id: userId, name: 'Anurag' });
    expect(result.workspace).toEqual(wsDoc);
    expect(result.membership).toEqual(memDoc);
  });
});
