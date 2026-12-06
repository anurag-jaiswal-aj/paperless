import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { withMutationScope } from '../middleware/quiescenceGate.js';
import { createRateLimiter, userOrIpKey } from '../middleware/rateLimitPolicy.js';
import {
  listMyWorkspaces,
  listMembers,
  updateMemberRole,
  removeMember,
  createInvitation,
  listInvitations,
  revokeInvitation,
  transferOwnership
} from '../controllers/workspaceController.js';

const router = express.Router();

const workspaceReadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  testMax: 10000,
  envVar: 'WORKSPACE_READ_RATE_LIMIT',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many workspace read requests' }
});

const workspaceMutationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  testMax: 10000,
  envVar: 'WORKSPACE_MUTATION_RATE_LIMIT',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many workspace mutation requests' }
});

const invitationCreateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  testMax: 1000,
  envVar: 'INVITATION_CREATE_RATE_LIMIT_MAX',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many invitation requests' }
});

router.get('/', protect, workspaceReadLimiter, listMyWorkspaces);
router.get(
  '/:workspaceId/members',
  protect,
  validateObjectId('workspaceId'),
  workspaceReadLimiter,
  listMembers
);
router.patch(
  '/:workspaceId/members/:memberId',
  protect,
  validateObjectId('workspaceId', 'memberId'),
  workspaceMutationLimiter,
  withMutationScope(updateMemberRole)
);
router.delete(
  '/:workspaceId/members/:memberId',
  protect,
  validateObjectId('workspaceId', 'memberId'),
  workspaceMutationLimiter,
  withMutationScope(removeMember)
);
router.get(
  '/:workspaceId/invitations',
  protect,
  validateObjectId('workspaceId'),
  workspaceReadLimiter,
  listInvitations
);
router.post(
  '/:workspaceId/invitations',
  protect,
  validateObjectId('workspaceId'),
  invitationCreateLimiter,
  withMutationScope(createInvitation)
);
router.delete(
  '/:workspaceId/invitations/:invitationId',
  protect,
  validateObjectId('workspaceId', 'invitationId'),
  workspaceMutationLimiter,
  withMutationScope(revokeInvitation)
);
router.post(
  '/:workspaceId/transfer-ownership',
  protect,
  validateObjectId('workspaceId'),
  workspaceMutationLimiter,
  withMutationScope(transferOwnership)
);

export default router;
