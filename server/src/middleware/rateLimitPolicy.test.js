import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  createRateLimitHandler,
  createRateLimiter,
  ipKey,
  userOrIpKey,
  formSubmissionKey,
  authenticatedFormKey
} from './rateLimitPolicy.js';

describe('rateLimitPolicy', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  describe('key generators', () => {
    it('userOrIpKey uses req.user._id or req.user.id when present, otherwise falls back to IP', () => {
      expect(userOrIpKey({ user: { _id: '507f1f77bcf86cd799439011' }, ip: '1.2.3.4' })).toBe(
        '507f1f77bcf86cd799439011'
      );
      expect(userOrIpKey({ user: { id: 'user-123' }, ip: '1.2.3.4' })).toBe('user-123');

      const ipResult = userOrIpKey({ ip: '1.2.3.4' });
      expect(ipResult).toBe(ipKey({ ip: '1.2.3.4' }));
      expect(ipResult).not.toBe('unknown');
      expect(userOrIpKey({})).toBe('unknown');
    });

    it('formSubmissionKey scopes by valid ObjectId formId and IP, or "invalid"', () => {
      const validId = '507f1f77bcf86cd799439011';
      expect(formSubmissionKey({ params: { formId: validId }, ip: '1.2.3.4' })).toBe(
        `${validId}:${ipKey({ ip: '1.2.3.4' })}`
      );
      expect(formSubmissionKey({ params: { formId: 'not-an-id' }, ip: '1.2.3.4' })).toBe(
        `invalid:${ipKey({ ip: '1.2.3.4' })}`
      );
    });

    it('authenticatedFormKey includes user, formId, and IP', () => {
      const validId = '507f1f77bcf86cd799439011';
      expect(
        authenticatedFormKey({
          user: { _id: 'user-1' },
          params: { formId: validId },
          ip: '1.2.3.4'
        })
      ).toBe(`user-1:${validId}:${ipKey({ ip: '1.2.3.4' })}`);
    });
  });

  describe('createRateLimitHandler', () => {
    it('returns standardized 429 JSON with requestId and sets Retry-After header if missing', () => {
      const handler = createRateLimitHandler('Slow down');
      const headers = {};
      const res = {
        getHeader: vi.fn((name) => headers[name]),
        setHeader: vi.fn((name, val) => {
          headers[name] = val;
        }),
        status: vi.fn().mockReturnThis(),
        json: vi.fn()
      };
      const req = { requestId: 'req-abc-123' };

      handler(req, res, () => {}, { windowMs: 60000 });

      expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '60');
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        message: 'Slow down',
        retryAfter: 60,
        requestId: 'req-abc-123'
      });
    });

    it('preserves existing Retry-After header and omits requestId when absent', () => {
      const handler = createRateLimitHandler('Rate limited');
      const res = {
        getHeader: vi.fn(() => '120'),
        setHeader: vi.fn(),
        status: vi.fn().mockReturnThis(),
        json: vi.fn()
      };

      handler({}, res, () => {}, { windowMs: 60000 });

      expect(res.setHeader).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        message: 'Rate limited',
        retryAfter: 120
      });
    });
  });

  describe('createRateLimiter', () => {
    it('applies testMax override in test environment and returns standardized 429 response', async () => {
      const app = express();
      app.use((req, _res, next) => {
        req.requestId = 'req-test-1';
        next();
      });
      app.use(
        createRateLimiter({
          windowMs: 60000,
          max: 100,
          testMax: 2,
          message: 'Test limit exceeded'
        })
      );
      app.get('/ping', (_req, res) => res.json({ ok: true }));

      await request(app).get('/ping').expect(200);
      await request(app).get('/ping').expect(200);
      const blocked = await request(app).get('/ping').expect(429);

      expect(blocked.headers['retry-after']).toBeDefined();
      expect(blocked.body).toEqual({
        success: false,
        message: 'Test limit exceeded',
        retryAfter: expect.any(Number),
        requestId: 'req-test-1'
      });
    });
  });
});
