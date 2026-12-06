import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import {
  listMembers,
  updateMemberRole,
  removeMember,
  createInvitation,
  acceptInvitation,
  transferOwnership
} from './workspaceController.js';
import User from '../models/user.js';
import Workspace from '../models/workspace.js';
import WorkspaceMembership from '../models/workspaceMembership.js';
import WorkspaceInvitation from '../models/workspaceInvitation.js';
import WorkspaceAuditLog from '../models/workspaceAuditLog.js';
import { authorizeWorkspaceAction } from '../services/workspaceAuthService.js';

vi.mock('../models/user.js');
vi.mock('../models/workspace.js');
vi.mock('../models/workspaceMembership.js');
vi.mock('../models/workspaceInvitation.js', () => ({
  INVITATION_ROLES: ['admin', 'editor', 'viewer'],
  default: {
    updateMany: vi.fn(),
    create: vi.fn(),
    find: vi.fn(),
    findOneAndUpdate: vi.fn()
  }
}));
vi.mock('../models/workspaceAuditLog.js');
vi.mock('../services/workspaceAuthService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  authorizeWorkspaceAction: vi.fn()
}));
vi.mock('../utils/dbTransaction.js', () => ({
  withRequiredTransaction: vi.fn(async (fn) => fn({}))
}));

const mockRes = () => {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
};

describe('M62.2 Membership, Invitations & Ownership Transfer', () => {
  const workspaceId = new mongoose.Types.ObjectId().toString();
  const ownerId = new mongoose.Types.ObjectId().toString();
  const targetUserId = new mongoose.Types.ObjectId().toString();
  const memberId = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    vi.clearAllMocks();
    WorkspaceAuditLog.create.mockResolvedValue({});
  });

  it('lists active members and rejects non-members with 403', async () => {
    authorizeWorkspaceAction.mockResolvedValueOnce({
      authorized: false,
      statusCode: 403,
      message: 'Not a member of this workspace'
    });
    const res403 = mockRes();
    await listMembers({ params: { workspaceId }, user: { id: targetUserId } }, res403, vi.fn());
    expect(res403.status).toHaveBeenCalledWith(403);

    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'viewer' });
    WorkspaceMembership.find.mockReturnValue({
      populate: vi.fn().mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            _id: memberId,
            userId: { _id: ownerId, name: 'Owner', email: 'owner@example.com' },
            role: 'owner',
            status: 'active',
            joinedAt: new Date()
          }
        ])
      })
    });
    const res200 = mockRes();
    await listMembers({ params: { workspaceId }, user: { id: ownerId } }, res200, vi.fn());
    expect(res200.status).toHaveBeenCalledWith(200);
    expect(res200.json.mock.calls[0][0].data[0].role).toBe('owner');
  });

  it('enforces role update rules (admin cannot assign admin, owner cannot be demoted)', async () => {
    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'admin' });
    const resAdmin = mockRes();
    await updateMemberRole(
      { params: { workspaceId, memberId }, user: { id: ownerId }, body: { role: 'admin' } },
      resAdmin,
      vi.fn()
    );
    expect(resAdmin.status).toHaveBeenCalledWith(403);

    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'owner' });
    WorkspaceMembership.findOne.mockResolvedValueOnce({
      _id: memberId,
      userId: { toString: () => targetUserId },
      role: 'owner',
      status: 'active'
    });
    const resOwner = mockRes();
    await updateMemberRole(
      { params: { workspaceId, memberId }, user: { id: ownerId }, body: { role: 'editor' } },
      resOwner,
      vi.fn()
    );
    expect(resOwner.status).toHaveBeenCalledWith(403);
  });

  it('prevents removing owner and marks non-owner member as removed', async () => {
    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'owner' });
    WorkspaceMembership.findOne.mockResolvedValueOnce({
      _id: memberId,
      userId: ownerId,
      role: 'owner',
      status: 'active'
    });
    const resOwner = mockRes();
    await removeMember(
      { params: { workspaceId, memberId }, user: { id: ownerId } },
      resOwner,
      vi.fn()
    );
    expect(resOwner.status).toHaveBeenCalledWith(403);

    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'owner' });
    const save = vi.fn().mockResolvedValue(true);
    const targetDoc = {
      _id: memberId,
      userId: targetUserId,
      role: 'editor',
      status: 'active',
      save
    };
    WorkspaceMembership.findOne.mockResolvedValueOnce(targetDoc);
    const resOk = mockRes();
    await removeMember(
      { params: { workspaceId, memberId }, user: { id: ownerId } },
      resOk,
      vi.fn()
    );
    expect(resOk.status).toHaveBeenCalledWith(200);
    expect(targetDoc.status).toBe('removed');
    expect(save).toHaveBeenCalled();
  });

  it('creates invitation with hashed token and accepts matching authenticated user', async () => {
    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'owner' });
    User.findOne.mockResolvedValueOnce(null);
    WorkspaceInvitation.updateMany.mockResolvedValueOnce({});
    WorkspaceInvitation.create.mockImplementation(async (doc) => ({
      _id: 'inv_1',
      ...doc
    }));

    const resCreate = mockRes();
    await createInvitation(
      {
        params: { workspaceId },
        user: { id: ownerId },
        body: { email: 'invitee@example.com', role: 'editor' }
      },
      resCreate,
      vi.fn()
    );
    expect(resCreate.status).toHaveBeenCalledWith(201);
    const created = resCreate.json.mock.calls[0][0].data;
    expect(created.token).toBeTruthy();
    expect(created.tokenHash).toBeUndefined();

    WorkspaceInvitation.findOneAndUpdate.mockResolvedValueOnce({
      _id: 'inv_1',
      workspaceId,
      role: 'editor'
    });
    WorkspaceMembership.findOneAndUpdate.mockResolvedValueOnce({
      workspaceId,
      role: 'editor',
      status: 'active'
    });

    const resAccept = mockRes();
    await acceptInvitation(
      { user: { id: targetUserId, email: 'invitee@example.com' }, body: { token: created.token } },
      resAccept,
      vi.fn()
    );
    expect(resAccept.status).toHaveBeenCalledWith(200);
    expect(resAccept.json.mock.calls[0][0].data.role).toBe('editor');
  });

  it('transfers ownership atomically on non-personal workspace and rejects personal workspace', async () => {
    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'owner' });
    Workspace.findById.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({ _id: workspaceId, isPersonal: true })
    });
    const resPersonal = mockRes();
    await transferOwnership(
      { params: { workspaceId }, user: { id: ownerId }, body: { targetUserId } },
      resPersonal,
      vi.fn()
    );
    expect(resPersonal.status).toHaveBeenCalledWith(400);

    authorizeWorkspaceAction.mockResolvedValueOnce({ authorized: true, role: 'owner' });
    Workspace.findById.mockReturnValueOnce({
      session: vi.fn().mockResolvedValue({ _id: workspaceId, isPersonal: false })
    });
    const targetSave = vi.fn().mockResolvedValue(true);
    const ownerSave = vi.fn().mockResolvedValue(true);
    const targetMem = { role: 'editor', status: 'active', save: targetSave };
    const ownerMem = { role: 'owner', status: 'active', save: ownerSave };
    WorkspaceMembership.findOne
      .mockReturnValueOnce({ session: vi.fn().mockResolvedValue(targetMem) })
      .mockReturnValueOnce({ session: vi.fn().mockResolvedValue(ownerMem) });

    const resOk = mockRes();
    await transferOwnership(
      { params: { workspaceId }, user: { id: ownerId }, body: { targetUserId } },
      resOk,
      vi.fn()
    );
    expect(resOk.status).toHaveBeenCalledWith(200);
    expect(targetMem.role).toBe('owner');
    expect(ownerMem.role).toBe('admin');
  });
});
