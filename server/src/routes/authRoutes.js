import express from 'express';
import {
  register,
  login,
  getMe,
  refreshToken,
  logout,
  forgotPassword,
  resetPassword
} from '../controllers/authController.js';
import { withMutationScope } from '../middleware/quiescenceGate.js';
import { protect } from '../middleware/authMiddleware.js';

import { createRateLimiter } from '../middleware/rateLimitPolicy.js';

export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  testMax: 1000,
  message: 'Too many requests from this IP, please try again later.'
});

export const passwordLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: 'Too many password reset attempts, please try again later.'
});

const router = express.Router();

router.use(authLimiter);

// Public routes
router.post('/register', withMutationScope(register));
// Progressive login protection is strictly encapsulated inside login controller (scoped exclusively to POST /login)
router.post('/login', withMutationScope(login));
router.post('/refresh', withMutationScope(refreshToken));
router.post('/logout', withMutationScope(logout));

// Password reset routes
router.post('/forgotpassword', passwordLimiter, withMutationScope(forgotPassword));
router.post('/resetpassword', passwordLimiter, withMutationScope(resetPassword));
router.put('/resetpassword', passwordLimiter, withMutationScope(resetPassword));
router.put('/resetpassword/:resettoken', passwordLimiter, withMutationScope(resetPassword));

// Protected routes
router.get('/me', protect, getMe);

export default router;
