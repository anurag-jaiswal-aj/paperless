import crypto from 'node:crypto';
import User from '../models/user.js';
import Workspace from '../models/workspace.js';
import WorkspaceMembership from '../models/workspaceMembership.js';
import WorkspaceInvitation, { INVITATION_ROLES } from '../models/workspaceInvitation.js';
import WorkspaceAuditLog from '../models/workspaceAuditLog.js';
import { withRequiredTransaction } from '../utils/dbTransaction.js';
import { WORKSPACE_ACTIONS, authorizeWorkspaceAction } from '../services/workspaceAuthService.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hashInvitationToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export const listMyWorkspaces = async (req, res, next) => {
  try {
    const memberships = await WorkspaceMembership.find({
      userId: req.user.id,
      status: 'active'
    })
      .populate('workspaceId', 'name isPersonal createdAt')
      .sort({ createdAt: 1 });

    const data = memberships
      .filter((m) => m.workspaceId)
      .map((m) => ({
        id: m.workspaceId._id,
        name: m.workspaceId.name,
        isPersonal: Boolean(m.workspaceId.isPersonal),
        role: m.role,
        joinedAt: m.joinedAt
      }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const listMembers = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.VIEW_RESOURCES
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const members = await WorkspaceMembership.find({
      workspaceId: req.params.workspaceId,
      status: 'active'
    })
      .populate('userId', 'name email')
      .sort({ createdAt: 1 });

    const data = members.map((m) => ({
      id: m._id,
      userId: m.userId?._id || m.userId,
      name: m.userId?.name || '',
      email: m.userId?.email || '',
      role: m.role,
      status: m.status,
      joinedAt: m.joinedAt
    }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateMemberRole = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.MANAGE_MEMBERS
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const nextRole = req.body?.role;
    if (!INVITATION_ROLES.includes(nextRole)) {
      return res.status(400).json({
        success: false,
        message: 'Role must be one of: admin, editor, viewer'
      });
    }

    if (authz.role === 'admin' && nextRole === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Only workspace owners can assign the admin role'
      });
    }

    const target = await WorkspaceMembership.findOne({
      _id: req.params.memberId,
      workspaceId: req.params.workspaceId,
      status: 'active'
    });
    if (!target) {
      return res.status(404).json({ success: false, message: 'Member not found' });
    }

    if (target.role === 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Workspace owner role cannot be changed via role update'
      });
    }

    if (target.userId.toString() === String(req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'Members cannot modify their own role'
      });
    }

    const previousRole = target.role;
    target.role = nextRole;
    await target.save();

    await WorkspaceAuditLog.create({
      workspaceId: req.params.workspaceId,
      actorId: req.user.id,
      targetId: target.userId,
      action: 'member_role_updated',
      metadata: { previousRole, nextRole }
    });

    return res.status(200).json({
      success: true,
      data: {
        id: target._id,
        userId: target.userId,
        role: target.role,
        status: target.status
      }
    });
  } catch (error) {
    next(error);
  }
};

export const removeMember = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.MANAGE_MEMBERS
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const target = await WorkspaceMembership.findOne({
      _id: req.params.memberId,
      workspaceId: req.params.workspaceId,
      status: 'active'
    });
    if (!target) {
      return res.status(404).json({ success: false, message: 'Member not found' });
    }

    if (target.role === 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Workspace owner cannot be removed'
      });
    }

    if (authz.role === 'admin' && target.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admins cannot remove other admins'
      });
    }

    target.status = 'removed';
    await target.save();

    await WorkspaceAuditLog.create({
      workspaceId: req.params.workspaceId,
      actorId: req.user.id,
      targetId: target.userId,
      action: 'member_removed',
      metadata: { role: target.role }
    });

    return res.status(200).json({ success: true, message: 'Member removed' });
  } catch (error) {
    next(error);
  }
};

export const createInvitation = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.MANAGE_MEMBERS
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!rawEmail || rawEmail.length > 254 || !EMAIL_RE.test(rawEmail)) {
      return res.status(400).json({ success: false, message: 'Valid email is required' });
    }

    const role = req.body?.role || 'viewer';
    if (!INVITATION_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invitation role must be one of: admin, editor, viewer'
      });
    }
    if (authz.role === 'admin' && role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Only workspace owners can invite admins'
      });
    }

    const existingUser = await User.findOne({ email: rawEmail });
    if (existingUser) {
      const existingMember = await WorkspaceMembership.findOne({
        workspaceId: req.params.workspaceId,
        userId: existingUser._id,
        status: 'active'
      });
      if (existingMember) {
        return res.status(409).json({
          success: false,
          message: 'User is already an active member of this workspace'
        });
      }
    }

    // Revoke any prior pending invitation for same workspace + email
    await WorkspaceInvitation.updateMany(
      { workspaceId: req.params.workspaceId, email: rawEmail, status: 'pending' },
      { $set: { status: 'revoked', revokedAt: new Date() } }
    );

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashInvitationToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

    const invitation = await WorkspaceInvitation.create({
      workspaceId: req.params.workspaceId,
      email: rawEmail,
      role,
      tokenHash,
      status: 'pending',
      invitedBy: req.user.id,
      expiresAt
    });

    await WorkspaceAuditLog.create({
      workspaceId: req.params.workspaceId,
      actorId: req.user.id,
      action: 'invitation_created',
      metadata: { email: rawEmail, role, invitationId: invitation._id }
    });

    return res.status(201).json({
      success: true,
      data: {
        id: invitation._id,
        workspaceId: invitation.workspaceId,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        token: rawToken
      }
    });
  } catch (error) {
    next(error);
  }
};

export const listInvitations = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.MANAGE_MEMBERS
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const invitations = await WorkspaceInvitation.find({
      workspaceId: req.params.workspaceId,
      status: 'pending'
    })
      .select('-tokenHash')
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, data: invitations });
  } catch (error) {
    next(error);
  }
};

export const revokeInvitation = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.MANAGE_MEMBERS
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const updated = await WorkspaceInvitation.findOneAndUpdate(
      {
        _id: req.params.invitationId,
        workspaceId: req.params.workspaceId,
        status: 'pending'
      },
      { $set: { status: 'revoked', revokedAt: new Date() } },
      { new: true }
    );
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Pending invitation not found' });
    }

    await WorkspaceAuditLog.create({
      workspaceId: req.params.workspaceId,
      actorId: req.user.id,
      action: 'invitation_revoked',
      metadata: { invitationId: updated._id, email: updated.email }
    });

    return res.status(200).json({ success: true, message: 'Invitation revoked' });
  } catch (error) {
    next(error);
  }
};

export const acceptInvitation = async (req, res, next) => {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken) {
      return res.status(400).json({ success: false, message: 'Invitation token is required' });
    }

    const tokenHash = hashInvitationToken(rawToken);
    const userEmail = String(req.user.email || '')
      .trim()
      .toLowerCase();

    const result = await withRequiredTransaction(
      async (session) => {
        const now = new Date();
        const invitation = await WorkspaceInvitation.findOneAndUpdate(
          {
            tokenHash,
            status: 'pending',
            expiresAt: { $gt: now },
            email: userEmail
          },
          {
            $set: {
              status: 'accepted',
              acceptedAt: now,
              acceptedBy: req.user.id
            }
          },
          { new: true, session }
        );

        if (!invitation) {
          return {
            statusCode: 400,
            message: 'Invitation is invalid, expired, revoked, or does not match your account email'
          };
        }

        const membership = await WorkspaceMembership.findOneAndUpdate(
          { workspaceId: invitation.workspaceId, userId: req.user.id },
          {
            $set: {
              role: invitation.role,
              status: 'active',
              joinedAt: now
            }
          },
          { upsert: true, new: true, session }
        );

        await WorkspaceAuditLog.create(
          [
            {
              workspaceId: invitation.workspaceId,
              actorId: req.user.id,
              targetId: req.user.id,
              action: 'invitation_accepted',
              metadata: { invitationId: invitation._id, role: invitation.role }
            }
          ],
          { session }
        );

        return { statusCode: 200, membership };
      },
      { partitionKey: req.user.id }
    );

    if (result.statusCode !== 200) {
      return res.status(result.statusCode).json({ success: false, message: result.message });
    }

    return res.status(200).json({
      success: true,
      data: {
        workspaceId: result.membership.workspaceId,
        role: result.membership.role,
        status: result.membership.status
      }
    });
  } catch (error) {
    next(error);
  }
};

export const transferOwnership = async (req, res, next) => {
  try {
    const authz = await authorizeWorkspaceAction(
      req.params.workspaceId,
      req.user.id,
      WORKSPACE_ACTIONS.TRANSFER_OWNERSHIP
    );
    if (!authz.authorized) {
      return res.status(authz.statusCode).json({ success: false, message: authz.message });
    }

    const targetUserId = req.body?.targetUserId;
    if (!targetUserId || String(targetUserId) === String(req.user.id)) {
      return res.status(400).json({
        success: false,
        message: 'A valid targetUserId different from current owner is required'
      });
    }

    const result = await withRequiredTransaction(
      async (session) => {
        const workspace = await Workspace.findById(req.params.workspaceId).session(session);
        if (!workspace) {
          return { statusCode: 404, message: 'Workspace not found' };
        }
        if (workspace.isPersonal) {
          return {
            statusCode: 400,
            message: 'Personal workspace ownership cannot be transferred'
          };
        }

        const targetMembership = await WorkspaceMembership.findOne({
          workspaceId: req.params.workspaceId,
          userId: targetUserId,
          status: 'active'
        }).session(session);
        if (!targetMembership) {
          return {
            statusCode: 404,
            message: 'Target user must be an active member of this workspace'
          };
        }

        const currentOwnerMembership = await WorkspaceMembership.findOne({
          workspaceId: req.params.workspaceId,
          userId: req.user.id,
          role: 'owner',
          status: 'active'
        }).session(session);
        if (!currentOwnerMembership) {
          return { statusCode: 403, message: 'Caller is no longer the workspace owner' };
        }

        targetMembership.role = 'owner';
        await targetMembership.save({ session });

        currentOwnerMembership.role = 'admin';
        await currentOwnerMembership.save({ session });

        await WorkspaceAuditLog.create(
          [
            {
              workspaceId: req.params.workspaceId,
              actorId: req.user.id,
              targetId: targetUserId,
              action: 'ownership_transferred',
              metadata: { previousOwnerId: req.user.id, newOwnerId: targetUserId }
            }
          ],
          { session }
        );

        return { statusCode: 200 };
      },
      { partitionKey: req.params.workspaceId }
    );

    if (result.statusCode !== 200) {
      return res.status(result.statusCode).json({ success: false, message: result.message });
    }

    return res.status(200).json({ success: true, message: 'Ownership transferred successfully' });
  } catch (error) {
    next(error);
  }
};
