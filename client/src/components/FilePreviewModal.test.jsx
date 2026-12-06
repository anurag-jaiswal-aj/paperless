import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FilePreviewModal, { isPreviewableMimeType } from './FilePreviewModal';

describe('FilePreviewModal', () => {
  it('identifies previewable MIME types safely', () => {
    expect(isPreviewableMimeType('image/png')).toBe(true);
    expect(isPreviewableMimeType('application/pdf')).toBe(true);
    expect(isPreviewableMimeType('text/plain')).toBe(true);
    expect(isPreviewableMimeType('text/html')).toBe(false);
    expect(isPreviewableMimeType('image/svg+xml')).toBe(false);
  });

  it('renders image preview and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <FilePreviewModal
        file={{
          fileName: 'receipt.png',
          mimeType: 'image/png',
          downloadUrl: '/api/responses/f1/r1/file/q1',
          inlineUrl: '/api/responses/f1/r1/file/q1?inline=1'
        }}
        onClose={onClose}
      />
    );

    expect(screen.getByRole('dialog')).toBeTruthy();
    const img = screen.getByAltText('receipt.png');
    expect(img.getAttribute('src')).toBe('/api/responses/f1/r1/file/q1?inline=1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders PDF iframe preview', () => {
    render(
      <FilePreviewModal
        file={{
          fileName: 'invoice.pdf',
          mimeType: 'application/pdf',
          downloadUrl: '/api/responses/f1/r1/file/q1',
          inlineUrl: '/api/responses/f1/r1/file/q1?inline=1'
        }}
        onClose={vi.fn()}
      />
    );

    const frame = screen.getByTitle('invoice.pdf');
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('src')).toBe('/api/responses/f1/r1/file/q1?inline=1');
  });
});
