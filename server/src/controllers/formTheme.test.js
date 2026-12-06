import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { createForm, updateFormSettings, getForm } from './formController.js';
import Form from '../models/form.js';
import Question from '../models/question.js';

vi.mock('../models/form.js');
vi.mock('../models/question.js');
vi.mock('../services/workspaceAuthService.js', () => ({
  resolvePersonalWorkspaceId: vi.fn().mockResolvedValue(null)
}));
vi.mock('../utils/dbTransaction.js', () => ({
  withRequiredTransaction: vi.fn(async (fn) => fn({})),
  withTransaction: vi.fn(async (fn) => fn({}))
}));

const mockRes = () => {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
};

describe('Form Theme Security & Compatibility', () => {
  const ownerId = new mongoose.Types.ObjectId().toString();
  const formId = new mongoose.Types.ObjectId().toString();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a form with valid theme', async () => {
    const created = {
      _id: formId,
      ownerId,
      title: 'Branded Form',
      theme: {
        accentColor: '#112233',
        backgroundColor: '#f8fafc',
        headerText: 'Acme Corp',
        logoUrl: 'https://example.com/logo.png'
      }
    };
    Form.create.mockResolvedValue([created]);

    const req = {
      user: { id: ownerId },
      body: {
        title: 'Branded Form',
        theme: created.theme
      }
    };
    const res = mockRes();
    await createForm(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, data: created })
    );
  });

  it('rejects CSS injection in accentColor', async () => {
    const req = {
      user: { id: ownerId },
      body: {
        title: 'Bad Form',
        theme: { accentColor: '#112233; background-image: url(https://evil.com)' }
      }
    };
    const res = mockRes();
    await createForm(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: expect.stringContaining('6-digit hex color')
      })
    );
  });

  it('rejects javascript: and http: URLs in logoUrl', async () => {
    for (const badUrl of [
      'javascript:alert(1)',
      'data:image/svg+xml,<svg onload=alert(1)>',
      'http://example.com/logo.png',
      '//evil.com/logo.png'
    ]) {
      const req = {
        user: { id: ownerId },
        body: {
          title: 'Bad Logo',
          theme: { logoUrl: badUrl }
        }
      };
      const res = mockRes();
      await createForm(req, res, vi.fn());
      expect(res.status).toHaveBeenCalledWith(400);
    }
  });

  it('rejects unauthorized theme update via updateFormSettings', async () => {
    const otherUserId = new mongoose.Types.ObjectId().toString();
    Form.findById.mockReturnValue({
      session: vi.fn().mockResolvedValue({
        _id: formId,
        ownerId: { toString: () => ownerId },
        status: 'draft',
        version: 1
      })
    });

    const req = {
      params: { id: formId },
      user: { id: otherUserId },
      body: { theme: { accentColor: '#112233' } }
    };
    const res = mockRes();
    await updateFormSettings(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('sanitizes malformed persisted theme data on public getForm', async () => {
    Form.findById.mockResolvedValue({
      _id: formId,
      ownerId: { toString: () => ownerId },
      title: 'Legacy + Malformed',
      description: '',
      status: 'published',
      settings: {},
      theme: {
        accentColor: 'red; color: blue',
        backgroundColor: '#ffffff',
        headerText: 'Hello',
        logoUrl: 'javascript:alert(1)'
      }
    });
    Question.find.mockReturnValue({
      sort: vi.fn().mockResolvedValue([])
    });

    const req = { params: { id: formId }, user: null };
    const res = mockRes();
    await getForm(req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    const payload = res.json.mock.calls[0][0];
    expect(payload.data.form.theme).toEqual({
      accentColor: '',
      backgroundColor: '#ffffff',
      headerText: 'Hello',
      logoUrl: ''
    });
  });
});
