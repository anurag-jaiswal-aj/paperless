import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { withMutationScope } from '../middleware/quiescenceGate.js';
import { createRateLimiter, userOrIpKey } from '../middleware/rateLimitPolicy.js';
import { acceptInvitation } from '../controllers/workspaceController.js';

const router = express.Router();

const invitationAcceptLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  testMax: 1000,
  envVar: 'INVITATION_ACCEPT_RATE_LIMIT_MAX',
  keyGenerator: userOrIpKey,
  message: { success: false, message: 'Too many invitation acceptance attempts' }
});

router.post('/accept', protect, invitationAcceptLimiter, withMutationScope(acceptInvitation));

export default router;
