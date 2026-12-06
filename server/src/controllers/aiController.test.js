import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import aiRoutes, { aiLimiter } from '../routes/aiRoutes.js';
import AIService from '../services/AIService.js';
import Response from '../models/response.js';
import { buildSafeResponseDataset } from './aiController.js';
import { errorHandler } from '../middleware/errorHandler.js';

const FORM_1_ID = '507f1f77bcf86cd799439011';
const FORM_2_ID = '507f1f77bcf86cd799439012';
const DELETING_FORM_ID = '507f1f77bcf86cd799439013';
const MISSING_FORM_ID = '507f1f77bcf86cd799439099';

// Mock auth middleware to easily simulate logged in user
vi.mock('../middleware/authMiddleware.js', () => ({
  protect: (req, res, next) => {
    req.user = { _id: 'user1', id: 'user1' };
    next();
  }
}));

vi.mock('../services/AIService.js', () => {
  return {
    default: {
      generateQuestions: vi.fn(),
      improveWriting: vi.fn(),
      consultForm: vi.fn(),
      summarizeResponses: vi.fn(),
      extractThemes: vi.fn(),
      categorizeResponses: vi.fn()
    }
  };
});

vi.mock('../models/form.js', () => ({
  default: {
    findById: vi.fn().mockImplementation((id) => {
      if (id === '507f1f77bcf86cd799439011')
        return {
          _id: '507f1f77bcf86cd799439011',
          ownerId: { toString: () => 'user1' },
          title: 'Test Form'
        };
      if (id === '507f1f77bcf86cd799439012')
        return {
          _id: '507f1f77bcf86cd799439012',
          ownerId: { toString: () => 'otherUser' },
          title: 'Other Form'
        };
      if (id === '507f1f77bcf86cd799439013')
        return {
          _id: '507f1f77bcf86cd799439013',
          ownerId: { toString: () => 'user1' },
          title: 'Deleting Form',
          status: 'deleting'
        };
      return null;
    })
  }
}));

vi.mock('../models/question.js', () => ({
  default: {
    find: vi.fn().mockReturnValue({
      sort: vi.fn().mockResolvedValue([
        {
          _id: 'q1',
          formId: '507f1f77bcf86cd799439011',
          type: 'short_text',
          label: 'Name',
          required: true
        }
      ]),
      lean: vi.fn().mockResolvedValue([
        {
          _id: 'q1',
          formId: '507f1f77bcf86cd799439011',
          type: 'short_text',
          label: 'Name',
          required: true
        }
      ])
    })
  }
}));

vi.mock('../models/response.js', () => ({
  default: {
    find: vi.fn().mockReturnValue({
      sort: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([
            {
              _id: 'res1',
              formId: '507f1f77bcf86cd799439011',
              answers: [{ questionId: 'q1', value: 'John' }],
              createdAt: new Date()
            }
          ])
        })
      })
    }),
    countDocuments: vi.fn().mockResolvedValue(1)
  }
}));

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  if (req.headers['x-request-id']) {
    req.id = req.headers['x-request-id'];
  }
  next();
});
// Apply the route which includes rate limiting and protect middlewares
app.use('/api/ai', aiRoutes);
app.use(errorHandler);

describe('AI Controller (Phase 6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
    if (aiLimiter && typeof aiLimiter.resetKey === 'function') {
      aiLimiter.resetKey('user1');
      aiLimiter.resetKey('127.0.0.1');
      aiLimiter.resetKey('::ffff:127.0.0.1');
      aiLimiter.resetKey('::1');
    }
  });

  describe('generateQuestionsHandler', () => {
    it('validates topic presence', async () => {
      const res = await request(app).post('/api/ai/questions/generate').send({});
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Topic is required');
    });

    it('delegates to AIService and returns validated questions', async () => {
      AIService.generateQuestions.mockResolvedValue([
        { type: 'short_text', label: 'Test Q', required: false }
      ]);

      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Testing', count: 5 });

      expect(res.status).toBe(200);
      expect(res.body.data[0].label).toBe('Test Q');
      expect(AIService.generateQuestions).toHaveBeenCalledWith({
        topic: 'Testing',
        count: 5,
        audience: undefined,
        formContext: null
      });
    });

    it('filters out invalid choice questions lacking options', async () => {
      AIService.generateQuestions.mockResolvedValue([
        { type: 'single_choice', label: 'Choice Q', required: false, options: ['only one'] },
        { type: 'short_text', label: 'Text Q', required: false }
      ]);

      const res = await request(app).post('/api/ai/questions/generate').send({ topic: 'Testing' });

      expect(res.status).toBe(200);
      // The single_choice should be removed because it has < 2 options
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].type).toBe('short_text');
    });

    it('validates formId in body and rejects malformed, missing, or unauthorized forms', async () => {
      // Malformed formId
      const resBad = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Testing', formId: 'invalid-form-id' });
      expect(resBad.status).toBe(400);
      expect(resBad.body.message).toBe('Invalid resource ID');

      // Missing formId
      const resMissing = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Testing', formId: MISSING_FORM_ID });
      expect(resMissing.status).toBe(404);
      expect(resMissing.body.message).toBe('Form not found');

      // Unauthorized formId
      const resUnauth = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Testing', formId: FORM_2_ID });
      expect(resUnauth.status).toBe(403);
      expect(resUnauth.body.message).toBe('Not authorized to access this form');
    });
  });

  describe('improveWritingHandler', () => {
    it('validates text presence and type', async () => {
      let res = await request(app).post('/api/ai/writing/improve').send({});
      expect(res.status).toBe(400);

      res = await request(app)
        .post('/api/ai/writing/improve')
        .send({ text: 'Hello', contentType: 'invalid' });
      expect(res.status).toBe(400);
    });

    it('delegates to AIService and returns improvements', async () => {
      AIService.improveWriting.mockResolvedValue({ improvedText: 'Better Q' });

      const res = await request(app)
        .post('/api/ai/writing/improve')
        .send({ text: 'Bad Q', contentType: 'question' });

      expect(res.status).toBe(200);
      expect(res.body.data.improvedText).toBe('Better Q');
    });
  });

  describe('consultantHandler', () => {
    it('rejects malformed formId route parameter with 400', async () => {
      const res = await request(app).post('/api/ai/consultant/invalid-form-id');
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Invalid resource ID');
    });

    it('returns 404 for missing form', async () => {
      const res = await request(app).post(`/api/ai/consultant/${MISSING_FORM_ID}`);
      expect(res.status).toBe(404);
    });

    it('returns 403 for unauthorized form', async () => {
      const res = await request(app).post(`/api/ai/consultant/${FORM_2_ID}`);
      expect(res.status).toBe(403);
    });

    it('delegates to AIService and returns recommendations', async () => {
      AIService.consultForm.mockResolvedValue({
        overallAssessment: 'Good',
        recommendations: [
          { category: 'clarity', severity: 'info', issue: 'issue', suggestion: 'fix' }
        ]
      });

      const res = await request(app).post(`/api/ai/consultant/${FORM_1_ID}`);
      expect(res.status).toBe(200);
      expect(res.body.data.overallAssessment).toBe('Good');
      expect(res.body.data.recommendations.length).toBe(1);
    });
  });

  describe('Phase 7: Response Intelligence', () => {
    describe('buildSafeResponseDataset', () => {
      it('rejects invalid date filters with 400 and clamps minimum maxResponses', async () => {
        const form = { _id: FORM_1_ID, title: 'Survey' };
        await expect(
          buildSafeResponseDataset(form, {
            startDate: 'not-a-date',
            endDate: 'also-invalid',
            maxResponses: -5
          })
        ).rejects.toThrow('Invalid startDate parameter');

        // Clamps minimum maxResponses with valid or absent dates
        const result = await buildSafeResponseDataset(form, {
          maxResponses: -5
        });

        expect(result.total).toBe(1);
        expect(Response.find).toHaveBeenCalledWith({
          formId: FORM_1_ID,
          commitStatus: { $ne: 'pending' }
        });

        const mockSort =
          Response.find.mock.results[Response.find.mock.results.length - 1].value.sort;
        const mockLimit = mockSort.mock.results[mockSort.mock.results.length - 1].value.limit;
        expect(mockLimit).toHaveBeenCalledWith(1);
      });

      it('correctly applies valid date filters and clamps upper bound maxResponses', async () => {
        const form = { _id: FORM_1_ID, title: 'Survey' };
        const result = await buildSafeResponseDataset(form, {
          startDate: '2026-01-01',
          endDate: '2026-01-31',
          maxResponses: 2000
        });

        expect(result.total).toBe(1);
        const lastCall = Response.find.mock.calls[Response.find.mock.calls.length - 1][0];
        expect(lastCall.formId).toBe(FORM_1_ID);
        expect(lastCall.createdAt.$gte).toEqual(new Date(Date.UTC(2026, 0, 1)));
        expect(lastCall.createdAt.$lt).toEqual(new Date(Date.UTC(2026, 1, 1)));

        const mockSort =
          Response.find.mock.results[Response.find.mock.results.length - 1].value.sort;
        const mockLimit = mockSort.mock.results[mockSort.mock.results.length - 1].value.limit;
        expect(mockLimit).toHaveBeenCalledWith(500);
      });
    });

    describe('responseSummaryHandler', () => {
      it('returns 403 for unauthorized form', async () => {
        const res = await request(app).post(`/api/ai/responses/summary/${FORM_2_ID}`);
        expect(res.status).toBe(403);
      });

      it('delegates to AIService and returns summary', async () => {
        AIService.summarizeResponses.mockResolvedValue({ overview: 'Test Overview' });

        const res = await request(app).post(`/api/ai/responses/summary/${FORM_1_ID}`);
        expect(res.status).toBe(200);
        expect(res.body.data.overview).toBe('Test Overview');
      });
    });

    describe('responseThemesHandler', () => {
      it('returns 403 for unauthorized form', async () => {
        const res = await request(app).post(`/api/ai/responses/themes/${FORM_2_ID}`);
        expect(res.status).toBe(403);
      });

      it('delegates to AIService and returns themes', async () => {
        AIService.extractThemes.mockResolvedValue({ themes: [{ name: 'Test Theme' }] });

        const res = await request(app).post(`/api/ai/responses/themes/${FORM_1_ID}`);
        expect(res.status).toBe(200);
        expect(res.body.data.themes[0].name).toBe('Test Theme');
      });
    });

    describe('responseCategorizeHandler', () => {
      it('returns 403 for unauthorized form', async () => {
        const res = await request(app).post(`/api/ai/responses/categorize/${FORM_2_ID}`);
        expect(res.status).toBe(403);
      });

      it('delegates to AIService and returns categories with responseIds, uncategorizedResponseIds, and responseMap', async () => {
        AIService.categorizeResponses.mockResolvedValue({
          categories: [{ name: 'Cat 1', responseIndexes: [0] }],
          uncategorizedResponseIndexes: []
        });

        const res = await request(app).post(`/api/ai/responses/categorize/${FORM_1_ID}`);
        expect(res.status).toBe(200);
        expect(res.body.data.categories[0].name).toBe('Cat 1');
        expect(res.body.data.categories[0].responseIndexes).toEqual([0]);
        expect(res.body.data.categories[0].responseIds).toEqual(['res1']);
        expect(res.body.data.uncategorizedResponseIndexes).toEqual([]);
        expect(res.body.data.uncategorizedResponseIds).toEqual([]);
        expect(res.body.data.responseMap['res1']).toEqual({
          id: 'res1',
          index: 0,
          number: 1,
          displayId: '#1'
        });
        expect(res.body.data.responseMap[0]).toEqual({
          id: 'res1',
          index: 0,
          number: 1,
          displayId: '#1'
        });
      });

      it('maps across 25 responses exceeding page size, filters hallucinated indexes, and preserves response identity', async () => {
        const mockResponses = Array.from({ length: 25 }, (_, i) => ({
          _id: `res_${i}`,
          formId: FORM_1_ID,
          answers: [{ questionId: 'q1', value: `Answer ${i}` }],
          createdAt: new Date(2026, 0, 25 - i)
        }));

        Response.countDocuments.mockResolvedValueOnce(25);
        Response.find.mockReturnValueOnce({
          sort: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue(mockResponses)
            })
          })
        });

        AIService.categorizeResponses.mockResolvedValueOnce({
          categories: [{ name: 'Feature Requests', responseIndexes: [0, 15, 99] }],
          uncategorizedResponseIndexes: [24, 100]
        });

        const res = await request(app).post(`/api/ai/responses/categorize/${FORM_1_ID}`);
        expect(res.status).toBe(200);
        const { categories, uncategorizedResponseIndexes, uncategorizedResponseIds, responseMap } =
          res.body.data;

        // Verify hallucinated indexes filtered out
        expect(categories[0].responseIndexes).toEqual([0, 15]);
        expect(categories[0].responseIds).toEqual(['res_0', 'res_15']);
        expect(uncategorizedResponseIndexes).toEqual([24]);
        expect(uncategorizedResponseIds).toEqual(['res_24']);

        // Verify reverse-chronological global numbering
        expect(responseMap['res_0'].number).toBe(25);
        expect(responseMap['res_0'].displayId).toBe('#25');
        expect(responseMap['res_15'].number).toBe(10);
        expect(responseMap['res_15'].displayId).toBe('#10');
        expect(responseMap['res_24'].number).toBe(1);
        expect(responseMap['res_24'].displayId).toBe('#1');

        // Verify prompt dataset sent to AIService does not leak internal responseId
        const aiCallPayload = AIService.categorizeResponses.mock.calls[0][0];
        expect(aiCallPayload.dataset[0]).toEqual({
          index: 0,
          answers: [{ question: 'Name', answer: 'Answer 0' }]
        });
        expect(aiCallPayload.dataset[0].responseId).toBeUndefined();
      });

      it('safely handles empty dataset when no responses exist', async () => {
        Response.find.mockReturnValueOnce({
          sort: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue([])
            })
          })
        });

        const res = await request(app).post(`/api/ai/responses/categorize/${FORM_1_ID}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({
          categories: [],
          uncategorizedResponseIndexes: [],
          uncategorizedResponseIds: [],
          responseMap: {}
        });
      });

      it('excludes non-semantic responses from valid categorization indexes while preserving global sequence numbering', async () => {
        const mockResponses = [
          {
            _id: 'res_0',
            formId: FORM_1_ID,
            answers: [{ questionId: 'q1', value: 'First response' }],
            createdAt: new Date(2026, 0, 3)
          },
          {
            _id: 'res_1',
            formId: FORM_1_ID,
            answers: [{ questionId: 'unknown_q', value: 'Non-semantic' }],
            createdAt: new Date(2026, 0, 2)
          },
          {
            _id: 'res_2',
            formId: FORM_1_ID,
            answers: [{ questionId: 'q1', value: 'Third response' }],
            createdAt: new Date(2026, 0, 1)
          }
        ];

        Response.countDocuments.mockResolvedValueOnce(3);
        Response.find.mockReturnValueOnce({
          sort: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue(mockResponses)
            })
          })
        });

        // AIService attempts to categorize index 1 (which had no semantic answers)
        AIService.categorizeResponses.mockResolvedValueOnce({
          categories: [{ name: 'Group 1', responseIndexes: [0, 1] }],
          uncategorizedResponseIndexes: [2]
        });

        const res = await request(app).post(`/api/ai/responses/categorize/${FORM_1_ID}`);
        expect(res.status).toBe(200);
        const { categories, uncategorizedResponseIndexes, uncategorizedResponseIds, responseMap } =
          res.body.data;

        // Index 1 was not in safe dataset, so it is filtered out from responseIndexes and responseIds
        expect(categories[0].responseIndexes).toEqual([0]);
        expect(categories[0].responseIds).toEqual(['res_0']);
        expect(uncategorizedResponseIndexes).toEqual([2]);
        expect(uncategorizedResponseIds).toEqual(['res_2']);

        // All 3 responses are in responseMap with correct sequence numbering (total = 3)
        expect(responseMap['res_0'].number).toBe(3);
        expect(responseMap['res_1'].number).toBe(2);
        expect(responseMap['res_2'].number).toBe(1);
      });

      it('correctly calculates global sequence numbering beyond 500 responses using totalMatching count', async () => {
        const mock500Responses = Array.from({ length: 500 }, (_, i) => ({
          _id: `res_${i}`,
          formId: FORM_1_ID,
          answers: [{ questionId: 'q1', value: `Answer ${i}` }],
          createdAt: new Date(2026, 0, 500 - i)
        }));

        Response.countDocuments.mockResolvedValueOnce(600);
        Response.find.mockReturnValueOnce({
          sort: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              lean: vi.fn().mockResolvedValue(mock500Responses)
            })
          })
        });

        AIService.categorizeResponses.mockResolvedValueOnce({
          categories: [{ name: 'High Volume Feedback', responseIndexes: [0, 499] }],
          uncategorizedResponseIndexes: []
        });

        const res = await request(app).post(`/api/ai/responses/categorize/${FORM_1_ID}`);
        expect(res.status).toBe(200);

        const { responseMap, categories } = res.body.data;
        // Verify newest response receives #600 and 500th response receives #101
        expect(responseMap['res_0'].number).toBe(600);
        expect(responseMap['res_0'].displayId).toBe('#600');
        expect(responseMap['res_499'].number).toBe(101);
        expect(responseMap['res_499'].displayId).toBe('#101');
        expect(responseMap[0].displayId).toBe('#600');
        expect(responseMap[499].displayId).toBe('#101');
        expect(categories[0].responseIds).toEqual(['res_0', 'res_499']);
      });
    });
  });

  describe('Error Handling and Rate Limiting', () => {
    it('handles AI_RATE_LIMIT_EXCEEDED gracefully', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_RATE_LIMIT_EXCEEDED'));
      const res = await request(app).post('/api/ai/questions/generate').send({ topic: 'Testing' });
      expect(res.status).toBe(429);
    });

    it('handles AI_PROVIDER_UNAVAILABLE gracefully', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_PROVIDER_UNAVAILABLE'));
      const res = await request(app).post('/api/ai/questions/generate').send({ topic: 'Testing' });
      expect(res.status).toBe(503);
    });

    it('handles AI_TIMEOUT gracefully', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_TIMEOUT'));
      const res = await request(app).post('/api/ai/questions/generate').send({ topic: 'Testing' });
      expect(res.status).toBe(503);
    });

    it('handles AI_INPUT_TOO_LARGE gracefully', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_INPUT_TOO_LARGE'));
      const res = await request(app).post('/api/ai/questions/generate').send({ topic: 'Testing' });
      expect(res.status).toBe(400);
    });

    it('handles AI_PROVIDER_REFUSAL gracefully', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_PROVIDER_REFUSAL'));
      const res = await request(app).post('/api/ai/questions/generate').send({ topic: 'Testing' });
      expect(res.status).toBe(400);
    });

    it('enforces express-rate-limit on AI routes', async () => {
      try {
        // Loop 21 times to trigger 429
        AIService.improveWriting.mockResolvedValue({ improvedText: 'test' });
        let finalStatus = 200;
        for (let i = 0; i < 21; i++) {
          const res = await request(app)
            .post('/api/ai/writing/improve')
            .send({ text: 'test', contentType: 'question' });
          finalStatus = res.status;
        }
        expect(finalStatus).toBe(429);
      } finally {
        if (aiLimiter && typeof aiLimiter.resetKey === 'function') {
          aiLimiter.resetKey('127.0.0.1');
          aiLimiter.resetKey('::ffff:127.0.0.1');
          aiLimiter.resetKey('::1');
        }
      }
    });
  });

  describe('Stage 4.3.3: Form Deleting State Guards', () => {
    it('returns 409 when generating questions targeting a deleting form', async () => {
      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Employee Feedback', formId: DELETING_FORM_ID });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Form is currently being deleted');
    });

    it('returns 409 for consultant endpoint when form is deleting', async () => {
      const res = await request(app).post(`/api/ai/consultant/${DELETING_FORM_ID}`);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Form is currently being deleted');
    });

    it('returns 409 for legacy summary endpoint when form is deleting', async () => {
      const res = await request(app).post(`/api/ai/summary/${DELETING_FORM_ID}`);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Form is currently being deleted');
    });

    it('returns 409 for response summary endpoint when form is deleting', async () => {
      const res = await request(app).post(`/api/ai/responses/summary/${DELETING_FORM_ID}`);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Form is currently being deleted');
    });

    it('returns 409 for response themes endpoint when form is deleting', async () => {
      const res = await request(app).post(`/api/ai/responses/themes/${DELETING_FORM_ID}`);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Form is currently being deleted');
    });

    it('returns 409 for response categorize endpoint when form is deleting', async () => {
      const res = await request(app).post(`/api/ai/responses/categorize/${DELETING_FORM_ID}`);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Form is currently being deleted');
    });
  });

  describe('Stage 4.3.6.2: AI Provider Error Mapping & Failure Resilience Suite (6 Tests)', () => {
    it('maps AI_AUTH_FAILED to HTTP 502 with standard message', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_AUTH_FAILED'));

      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Employee Wellness' });

      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        success: false,
        message: 'AI provider authentication failed'
      });
    });

    it('maps AI_SCHEMA_VALIDATION_FAILED to HTTP 400 with standard message', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_SCHEMA_VALIDATION_FAILED'));

      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Employee Wellness' });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        message: 'Invalid AI request or response'
      });
    });

    it('maps AI_PROVIDER_NOT_CONFIGURED to HTTP 503 with standard message', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_PROVIDER_NOT_CONFIGURED'));

      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Employee Wellness' });

      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        success: false,
        message: 'AI service temporarily unavailable'
      });
    });

    it('redacts sensitive credentials and raw error internals from public responses', async () => {
      const sensitiveErr = new Error('AI_AUTH_FAILED');
      sensitiveErr.apiKey = 'sk-proj-secret-key-12345';
      sensitiveErr.bearerToken = 'bearer-token-secret-xyz';
      sensitiveErr.providerConfig = { endpoint: 'https://api.openai.com/v1', key: 'secret' };
      AIService.generateQuestions.mockRejectedValue(sensitiveErr);

      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Employee Wellness' });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('AI provider authentication failed');
      const responseString = JSON.stringify(res.body);
      expect(responseString).not.toContain('sk-proj-secret-key-12345');
      expect(responseString).not.toContain('bearer-token-secret-xyz');
      expect(responseString).not.toContain('providerConfig');
      expect(res.body.apiKey).toBeUndefined();
      expect(res.body.bearerToken).toBeUndefined();
      expect(res.body.providerConfig).toBeUndefined();
    });

    it('preserves and propagates request correlation ID in error responses', async () => {
      AIService.generateQuestions.mockRejectedValue(new Error('AI_PROVIDER_NOT_CONFIGURED'));

      const testRequestId = 'req-ai-test-correlation-uuid-4362';
      const res = await request(app)
        .post('/api/ai/questions/generate')
        .set('X-Request-ID', testRequestId)
        .send({ topic: 'Employee Wellness' });

      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        success: false,
        message: 'AI service temporarily unavailable',
        requestId: testRequestId
      });
    });

    it('falls through to generic 500 error handling for unmapped unexpected provider errors without crashing', async () => {
      AIService.generateQuestions.mockRejectedValue(
        new Error('Unexpected lower-level socket hangup')
      );

      const res = await request(app)
        .post('/api/ai/questions/generate')
        .send({ topic: 'Employee Wellness' });

      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBeDefined();
    });
  });

  describe('M10: AI Insights Date-Range Consistency and Input Validation', () => {
    it('applies shared UTC date range to summary, themes, and categorize query', async () => {
      AIService.summarizeResponses.mockResolvedValueOnce({
        overview: 'Summary',
        keyInsights: [],
        caveats: []
      });

      const res = await request(app).post(
        `/api/ai/responses/summary/${FORM_1_ID}?startDate=2026-05-01&endDate=2026-05-31`
      );

      expect(res.status).toBe(200);
      const findCall = Response.find.mock.calls[Response.find.mock.calls.length - 1][0];
      expect(findCall.formId).toBe('507f1f77bcf86cd799439011');
      expect(findCall.commitStatus).toEqual({ $ne: 'pending' });
      expect(findCall.createdAt.$gte).toEqual(new Date(Date.UTC(2026, 4, 1)));
      expect(findCall.createdAt.$lt).toEqual(new Date(Date.UTC(2026, 5, 1))); // half-open next day
    });

    it('rejects invalid calendar dates with 400', async () => {
      const res = await request(app).post(
        `/api/ai/responses/summary/${FORM_1_ID}?startDate=2026-02-30`
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Invalid startDate');
    });

    it('rejects reversed date range with 400', async () => {
      const res = await request(app).post(
        `/api/ai/responses/themes/${FORM_1_ID}?startDate=2026-06-01&endDate=2026-05-01`
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('startDate cannot be after endDate');
    });

    it('rejects non-string date query parameters (arrays, objects, numbers) with 400', async () => {
      // Array parameter (e.g. ?startDate=2026-05-01&startDate=2026-05-02)
      let res = await request(app).post(
        `/api/ai/responses/summary/${FORM_1_ID}?startDate=2026-05-01&startDate=2026-05-02`
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('must be a string');

      // Object parameter (e.g. ?startDate[$gt]=2026-05-01)
      res = await request(app).post(
        `/api/ai/responses/themes/${FORM_1_ID}?startDate[gt]=2026-05-01`
      );
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('must be a string');

      // Non-string in body
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ startDate: 12345 });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('must be a string');
    });

    it('validates allowedCategories rejecting non-arrays, empty arrays, non-strings, whitespace, oversized, and duplicates', async () => {
      // 1. Non-array
      let res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: 'Not an array' });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('must be an array');

      // 2. Empty array
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: [] });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('cannot be empty');

      // 3. More than 15 items
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: Array.from({ length: 16 }, (_, i) => `Cat ${i}`) });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('cannot contain more than 15');

      // 4. Non-string entry
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: ['Valid', 123] });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('must be a string');

      // 5. Empty / whitespace string
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: ['Valid', '   '] });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('cannot be empty or whitespace only');

      // 6. Oversized entry (> 50 chars)
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: ['Valid', 'A'.repeat(51)] });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('cannot exceed 50 characters');

      // 7. Duplicate entries (case-insensitive)
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: ['Support', 'Billing', 'support'] });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Duplicate categories are not allowed');

      // Ensure AIService was never called for any of the above invalid requests
      expect(AIService.categorizeResponses).not.toHaveBeenCalled();

      // 8. Valid allowedCategories passes sanitized categories
      AIService.categorizeResponses.mockResolvedValueOnce({
        categories: [{ name: 'Support', responseIndexes: [0] }],
        uncategorizedResponseIndexes: []
      });
      res = await request(app)
        .post(`/api/ai/responses/categorize/${FORM_1_ID}`)
        .send({ allowedCategories: ['  Support  ', 'Billing'] });
      expect(res.status).toBe(200);
      expect(AIService.categorizeResponses).toHaveBeenCalledWith(
        expect.objectContaining({
          allowedCategories: ['Support', 'Billing']
        })
      );
    });
  });
});
