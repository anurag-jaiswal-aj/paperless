import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WebhookManager from './WebhookManager';
import { ToastProvider } from '../context/ToastContext';
import api from '../utils/api';

vi.mock('../utils/api');

const renderManager = (formId = 'form_123') =>
  render(
    <ToastProvider>
      <WebhookManager formId={formId} />
    </ToastProvider>
  );

describe('WebhookManager (M61.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) }
    });
  });

  it('renders empty state when no webhooks exist', async () => {
    api.get.mockResolvedValueOnce({ data: { success: true, data: [] } });
    renderManager();

    expect(await screen.findByText('No webhooks configured')).toBeTruthy();
  });

  it('creates a webhook, displays one-time secret, copies it, and clears on close', async () => {
    api.get.mockResolvedValueOnce({ data: { success: true, data: [] } }).mockResolvedValueOnce({
      data: {
        success: true,
        data: [
          {
            id: 'wh_1',
            formId: 'form_123',
            url: 'https://hooks.example.com/events',
            enabled: true,
            events: ['response.submitted'],
            secretPrefix: 'whsec_123456'
          }
        ]
      }
    });

    api.post.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          id: 'wh_1',
          url: 'https://hooks.example.com/events',
          secret: 'whsec_secret_once_only'
        }
      }
    });

    renderManager();
    await screen.findByText('No webhooks configured');

    fireEvent.click(screen.getByRole('button', { name: /add webhook/i }));
    fireEvent.change(screen.getByLabelText(/endpoint url/i), {
      target: { value: 'https://hooks.example.com/events' }
    });
    fireEvent.click(screen.getByRole('button', { name: /create webhook/i }));

    expect(await screen.findByText('whsec_secret_once_only')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /copy webhook secret/i }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('whsec_secret_once_only');
    });

    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(screen.queryByText('whsec_secret_once_only')).toBeNull();
  });

  it('rejects non-https URLs in create form', async () => {
    api.get.mockResolvedValueOnce({ data: { success: true, data: [] } });
    renderManager();
    await screen.findByText('No webhooks configured');

    fireEvent.click(screen.getByRole('button', { name: /add webhook/i }));
    fireEvent.change(screen.getByLabelText(/endpoint url/i), {
      target: { value: 'http://example.com/hook' }
    });
    fireEvent.click(screen.getByRole('button', { name: /create webhook/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('supports test delivery, delivery history, secret rotation, and delete confirmation', async () => {
    const wh = {
      id: 'wh_1',
      formId: 'form_123',
      url: 'https://hooks.example.com/events',
      enabled: true,
      events: ['response.submitted'],
      secretPrefix: 'whsec_123456'
    };

    api.get.mockImplementation((url) => {
      if (url.includes('/deliveries')) {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 'del_1',
                eventId: 'evt_1',
                eventType: 'response.submitted',
                status: 'retrying',
                attemptCount: 2,
                maxAttempts: 5,
                lastHttpStatus: 503,
                failureReason: 'HTTP 503',
                nextAttemptAt: '2026-12-06T12:30:00.000Z'
              }
            ]
          }
        });
      }
      return Promise.resolve({ data: { success: true, data: [wh] } });
    });

    api.post.mockImplementation((url) => {
      if (url.includes('/test')) {
        return Promise.resolve({
          data: { success: true, data: { delivered: true, statusCode: 200, error: null } }
        });
      }
      if (url.includes('/regenerate-secret')) {
        return Promise.resolve({
          data: { success: true, data: { ...wh, secret: 'whsec_rotated_999' } }
        });
      }
      return Promise.resolve({ data: { success: true } });
    });

    api.delete.mockResolvedValueOnce({ data: { success: true } });

    renderManager();
    await screen.findByText('https://hooks.example.com/events');

    // Test delivery
    fireEvent.click(screen.getByRole('button', { name: /send test to/i }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/forms/form_123/webhooks/wh_1/test');
    });

    // Delivery history
    fireEvent.click(screen.getByRole('button', { name: /view deliveries for/i }));
    expect(await screen.findByText('Retrying')).toBeTruthy();
    expect(screen.getByText('HTTP 503')).toBeTruthy();

    // Regenerate secret
    fireEvent.click(screen.getByRole('button', { name: /regenerate secret for/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^regenerate$/i }));
    expect(await screen.findByText('whsec_rotated_999')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));

    // Delete webhook
    fireEvent.click(screen.getByRole('button', { name: /delete webhook/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('/api/forms/form_123/webhooks/wh_1');
    });
  });
});
