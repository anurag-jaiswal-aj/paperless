import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider, useToast } from '../context/ToastContext';
import ConfirmDialog from './ConfirmDialog';
import NotFound from '../pages/NotFound';

function ToastTrigger() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.success('Saved!')}>
        Trigger Success
      </button>
      <button type="button" onClick={() => toast.error('Failed!')}>
        Trigger Error
      </button>
    </div>
  );
}

describe('M2 UX, Accessibility & Navigation', () => {
  it('ToastProvider renders and dismisses notifications', () => {
    render(
      <ToastProvider durationMs={0}>
        <ToastTrigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText('Trigger Success'));
    expect(screen.getByText('Saved!')).toBeTruthy();

    fireEvent.click(screen.getByText('Trigger Error'));
    expect(screen.getByText('Failed!')).toBeTruthy();

    const dismissButtons = screen.getAllByLabelText('Dismiss notification');
    fireEvent.click(dismissButtons[0]);
    expect(screen.queryByText('Saved!')).toBeNull();
  });

  it('ConfirmDialog handles confirm, cancel, Escape, and loading disabled state', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        isOpen
        title="Delete Item"
        description="Are you sure?"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText('Confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmDialog
        isOpen
        title="Delete Item"
        description="Are you sure?"
        isLoading
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(screen.getByText('Working...').disabled).toBe(true);
    expect(screen.getByText('Cancel').disabled).toBe(true);
  });

  it('NotFound renders 404 message and navigation links', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );
    expect(screen.getByText('404 — Page Not Found')).toBeTruthy();
    expect(screen.getByText('Go to Dashboard').getAttribute('href')).toBe('/dashboard');
  });
});
