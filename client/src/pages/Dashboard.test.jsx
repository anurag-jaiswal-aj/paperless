import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from './Dashboard';
import formReducer from '../store/formSlice';
import { ToastProvider } from '../context/ToastContext';
import api from '../utils/api';

vi.mock('../utils/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn()
  }
}));

const SAMPLE_FORMS = [
  {
    _id: 'f1',
    title: 'Customer Feedback',
    description: 'Q1 survey',
    status: 'published',
    responseCount: 12
  },
  {
    _id: 'f2',
    title: 'Employee Onboarding',
    description: 'HR intake',
    status: 'draft',
    responseCount: 0
  },
  {
    _id: 'f3',
    title: 'Event Registration',
    description: 'Annual summit',
    status: 'closed',
    responseCount: 45
  }
];

function renderDashboard() {
  const store = configureStore({
    reducer: { forms: formReducer }
  });
  return render(
    <Provider store={store}>
      <ToastProvider durationMs={0}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </ToastProvider>
    </Provider>
  );
}

describe('Dashboard Search, Status Filtering & Interactions (M5.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue({ data: { success: true, data: SAMPLE_FORMS } });
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn() }
    });
  });

  it('renders loading state, API error state, and empty-collection state', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Server error' } } });
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Server error')).toBeTruthy());

    api.get.mockResolvedValueOnce({ data: { success: true, data: [] } });
    renderDashboard();
    await waitFor(() => expect(screen.getByText('No forms yet')).toBeTruthy());
  });

  it('supports exact, partial, case-insensitive, whitespace-trimmed, and cleared search', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Customer Feedback')).toBeTruthy());

    const searchInput = screen.getByLabelText('Search forms by title');
    fireEvent.change(searchInput, { target: { value: '  customer  ' } });
    expect(screen.getByText('Customer Feedback')).toBeTruthy();
    expect(screen.queryByText('Employee Onboarding')).toBeNull();

    fireEvent.change(searchInput, { target: { value: 'Event Registration' } });
    expect(screen.getByText('Event Registration')).toBeTruthy();
    expect(screen.queryByText('Customer Feedback')).toBeNull();

    fireEvent.click(screen.getByLabelText('Clear search'));
    expect(screen.getByText('Customer Feedback')).toBeTruthy();
    expect(screen.getByText('Employee Onboarding')).toBeTruthy();
    expect(screen.getByText('Event Registration')).toBeTruthy();
  });

  it('filters by every supported status (all, draft, published, closed) and combines with search', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Customer Feedback')).toBeTruthy());

    const statusSelect = screen.getByLabelText('Filter forms by status');
    for (const [status, expectedTitle] of [
      ['draft', 'Employee Onboarding'],
      ['published', 'Customer Feedback'],
      ['closed', 'Event Registration']
    ]) {
      fireEvent.change(statusSelect, { target: { value: status } });
      expect(screen.getByText(expectedTitle)).toBeTruthy();
    }

    fireEvent.change(statusSelect, { target: { value: 'published' } });
    fireEvent.change(screen.getByLabelText('Search forms by title'), {
      target: { value: 'Nonexistent' }
    });
    expect(screen.getByText('No forms match your filters')).toBeTruthy();

    fireEvent.click(screen.getByText('Clear filters'));
    expect(screen.getByText('Customer Feedback')).toBeTruthy();
    expect(screen.getByText('Employee Onboarding')).toBeTruthy();
    expect(screen.getByText('Event Registration')).toBeTruthy();
  });

  it('preserves form card actions (Edit, Results, Share) and ConfirmDialog cancel/delete', async () => {
    api.delete.mockResolvedValueOnce({ data: { success: true } });
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Customer Feedback')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Filter forms by status'), {
      target: { value: 'published' }
    });
    expect(screen.getByText('Edit').closest('a').getAttribute('href')).toBe('/builder/f1');
    expect(screen.getByText('Results').closest('a').getAttribute('href')).toBe('/responses/f1');

    fireEvent.click(screen.getByText('Share'));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/form/f1`);

    fireEvent.click(screen.getByText('Delete'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getAllByText('Delete').pop());
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/api/forms/f1'));
    expect(screen.queryByText('Customer Feedback')).toBeNull();
  });

  it('duplicates a form, shows loading state only on that card, refreshes list, and handles errors', async () => {
    api.get.mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            _id: 'f1',
            title: 'Form A',
            status: 'published',
            description: 'Desc A',
            createdAt: '2026-11-01T00:00:00Z'
          },
          {
            _id: 'f2',
            title: 'Form B',
            status: 'draft',
            description: 'Desc B',
            createdAt: '2026-11-02T00:00:00Z'
          }
        ]
      }
    });

    let resolveDuplicate;
    api.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDuplicate = resolve;
        })
    );

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByLabelText('Duplicate Form A')).toBeTruthy();
      expect(screen.getByLabelText('Duplicate Form B')).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText('Duplicate Form A'));

    expect(screen.getByLabelText('Duplicate Form A').disabled).toBe(true);
    expect(screen.getByLabelText('Duplicate Form B').disabled).toBe(false);
    expect(api.post).toHaveBeenCalledWith('/api/forms/f1/duplicate');

    resolveDuplicate({
      data: { success: true, data: { form: { _id: 'f3', title: 'Form A (Copy)' } } }
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Duplicate Form A').disabled).toBe(false);
    });

    // Error case: shows error toast / message when duplication fails
    api.post.mockRejectedValueOnce({
      response: { data: { message: 'Cannot duplicate a deleting form' } }
    });
    fireEvent.click(screen.getByLabelText('Duplicate Form B'));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/forms/f2/duplicate');
    });
    await waitFor(() => {
      expect(screen.getByText('Cannot duplicate a deleting form')).toBeTruthy();
    });
  });

  it('renders pagination controls when multiple pages exist and fetches next page', async () => {
    api.get.mockImplementation((url) => {
      if (url.includes('page=2')) {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 'f-page2',
                title: 'Page 2 Form',
                status: 'published',
                responseCount: 1,
                updatedAt: '2026-01-01T00:00:00Z'
              }
            ],
            pagination: { page: 2, limit: 50, total: 51, pages: 2 }
          }
        });
      }
      return Promise.resolve({
        data: {
          success: true,
          data: SAMPLE_FORMS,
          pagination: { page: 1, limit: 50, total: 51, pages: 2 }
        }
      });
    });

    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('page=2'));
      expect(screen.getByText('Page 2 Form')).toBeTruthy();
    });

    // Server-side search when paginated
    fireEvent.change(screen.getByLabelText('Search forms by title'), {
      target: { value: 'Customer' }
    });
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('search=Customer'));
    });
  });

  it('M19: blocks share-link copy for draft and closed forms with toast feedback', async () => {
    navigator.clipboard.writeText.mockClear();
    api.get.mockResolvedValueOnce({ data: { success: true, data: SAMPLE_FORMS } });

    renderDashboard();
    await waitFor(() => {
      expect(screen.getByText('Customer Feedback')).toBeTruthy();
    });

    const shareButtons = screen.getAllByRole('button', { name: /Share/i });
    // SAMPLE_FORMS[1] is draft, SAMPLE_FORMS[2] is closed
    fireEvent.click(shareButtons[1]);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(screen.getByText('Form is currently a draft. Publish it before sharing.')).toBeTruthy();

    fireEvent.click(shareButtons[2]);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(screen.getByText('Form is closed and not accepting responses.')).toBeTruthy();
  });

  it('M25: prevents duplicate form creation and provides accessible Create Form modal with Escape & focus management', async () => {
    let resolveCreate;
    api.post.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    renderDashboard();
    const createTrigger = await screen.findByRole('button', { name: /New Form/i });
    createTrigger.focus();
    fireEvent.click(createTrigger);

    const dialog = await screen.findByRole('dialog', { name: /Create New Form/i });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const titleInput = screen.getByPlaceholderText(/Customer Feedback Survey/i);
    expect(document.activeElement).toBe(titleInput);

    // Escape closes modal and restores focus to trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.activeElement).toBe(createTrigger);

    // Reopen and test duplicate create prevention
    fireEvent.click(createTrigger);
    const titleInput2 = await screen.findByPlaceholderText(/Customer Feedback Survey/i);
    fireEvent.change(titleInput2, { target: { value: 'My New Form' } });

    const submitBtn = screen.getByRole('button', { name: /^Create Form$/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(api.post).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Creating\.\.\./i }).disabled).toBe(true);

    resolveCreate({ data: { data: { _id: 'new-form-1', title: 'My New Form', status: 'draft' } } });
    await waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
    });
  });
});
