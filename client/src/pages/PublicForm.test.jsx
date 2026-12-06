/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PublicForm, { validateQuestionAnswer } from './PublicForm';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../utils/api';

vi.mock('../utils/api');

describe('PublicForm Component - Question Types & Visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (formId = 'form-123') => {
    return render(
      <MemoryRouter initialEntries={[`/forms/${formId}`]}>
        <Routes>
          <Route path="/forms/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('renders rating, date, single_choice, and multiple_choice questions properly', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: { _id: 'form-123', title: 'Survey Form', description: 'Testing types' },
          questions: [
            {
              _id: 'q-rating',
              type: 'rating',
              label: 'Satisfaction Score',
              required: false,
              order: 0
            },
            { _id: 'q-date', type: 'date', label: 'Preferred Date', required: false, order: 1 },
            {
              _id: 'q-single',
              type: 'single_choice',
              label: 'Delivery Speed',
              options: ['Fast', 'Standard'],
              required: false,
              order: 2
            },
            {
              _id: 'q-multi',
              type: 'multiple_choice',
              label: 'Interests',
              options: ['Tech', 'Art', 'Sports'],
              required: false,
              order: 3
            },
            {
              _id: 'q-check',
              type: 'checkbox',
              label: 'Perks',
              options: ['Free Shipping', 'Discounts'],
              required: false,
              order: 4
            }
          ]
        }
      }
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Survey Form')).toBeTruthy();
      expect(screen.getByText('Satisfaction Score')).toBeTruthy();
      expect(screen.getByText('Preferred Date')).toBeTruthy();
      expect(screen.getByText('Delivery Speed')).toBeTruthy();
      expect(screen.getByText('Interests')).toBeTruthy();
      expect(screen.getByText('Perks')).toBeTruthy();
    });

    // Verify rating buttons (1 to 5)
    const ratingButtons = screen
      .getAllByRole('button')
      .filter((b) => ['1', '2', '3', '4', '5'].includes(b.textContent));
    expect(ratingButtons.length).toBe(5);

    // Click rating 4
    fireEvent.click(ratingButtons[3]); // Rating 4
    expect(ratingButtons[3].className).toContain('bg-gray-900');

    // Select date
    const dateInput = document.querySelector('input[type="date"]');
    expect(dateInput).toBeTruthy();
    fireEvent.change(dateInput, { target: { value: '2026-10-29' } });
    expect(dateInput.value).toBe('2026-10-29');

    // Select single choice
    const fastRadio = screen.getByLabelText('Fast');
    fireEvent.click(fastRadio);
    expect(fastRadio.checked).toBe(true);

    // Multi-select checkboxes
    const techCheck = screen.getByLabelText('Tech');
    const artCheck = screen.getByLabelText('Art');
    fireEvent.click(techCheck);
    fireEvent.click(artCheck);
    expect(techCheck.checked).toBe(true);
    expect(artCheck.checked).toBe(true);
  });

  it('validates required rating and required date on submission', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: { _id: 'form-123', title: 'Required Fields Form' },
          questions: [
            { _id: 'q-rating', type: 'rating', label: 'Required Rating', required: true, order: 0 },
            { _id: 'q-date', type: 'date', label: 'Required Date', required: true, order: 1 }
          ]
        }
      }
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Required Rating')).toBeTruthy();
    });

    const formElement = document.querySelector('form');

    // Attempt submission with rating missing
    fireEvent.submit(formElement);

    await waitFor(() => {
      expect(screen.getByText('Please answer: Required Rating')).toBeTruthy();
    });

    // Select rating 5
    const btn5 = screen.getByRole('button', { name: '5' });
    fireEvent.click(btn5);

    // Submit again with date missing
    fireEvent.submit(formElement);

    await waitFor(() => {
      expect(screen.getByText('Please answer: Required Date')).toBeTruthy();
    });

    // Fill date
    const dateInput = document.querySelector('input[type="date"]');
    fireEvent.change(dateInput, { target: { value: '2026-10-29' } });

    // Submit successfully
    api.post.mockResolvedValueOnce({ data: { success: true } });
    fireEvent.submit(formElement);

    await waitFor(() => {
      expect(screen.getByText('Thank You!')).toBeTruthy();
      expect(screen.getByText(/Your response has been recorded successfully/i)).toBeTruthy();
    });
  });

  it('evaluates conditional visibility when target question is a rating or multiple_choice', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: { _id: 'form-123', title: 'Conditional Form' },
          questions: [
            { _id: 'q-rating', type: 'rating', label: 'Rating', required: false, order: 0 },
            {
              _id: 'q-followup',
              type: 'short_text',
              label: 'Why the high score?',
              required: false,
              order: 1,
              visibilityRule: {
                targetQuestionId: 'q-rating',
                operator: 'equals',
                value: '5'
              }
            },
            {
              _id: 'q-multi',
              type: 'multiple_choice',
              label: 'Hobbies',
              options: ['Reading', 'Gaming'],
              required: false,
              order: 2
            },
            {
              _id: 'q-gamer-tag',
              type: 'short_text',
              label: 'What is your GamerTag?',
              required: false,
              order: 3,
              visibilityRule: {
                targetQuestionId: 'q-multi',
                operator: 'contains',
                value: 'Gaming'
              }
            }
          ]
        }
      }
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Rating')).toBeTruthy();
    });

    // Initially, dependent questions should NOT be visible
    expect(screen.queryByText('Why the high score?')).toBeNull();
    expect(screen.queryByText('What is your GamerTag?')).toBeNull();

    // Select Rating 4 -> followup still hidden
    const btn4 = screen.getByRole('button', { name: '4' });
    fireEvent.click(btn4);
    expect(screen.queryByText('Why the high score?')).toBeNull();

    // Select Rating 5 -> followup becomes visible
    const btn5 = screen.getByRole('button', { name: '5' });
    fireEvent.click(btn5);
    expect(screen.getByText('Why the high score?')).toBeTruthy();

    // Select 'Reading' -> gamer tag still hidden
    const readCheck = screen.getByLabelText('Reading');
    fireEvent.click(readCheck);
    expect(screen.queryByText('What is your GamerTag?')).toBeNull();

    // Select 'Gaming' -> gamer tag becomes visible
    const gameCheck = screen.getByLabelText('Gaming');
    fireEvent.click(gameCheck);
    expect(screen.getByText('What is your GamerTag?')).toBeTruthy();
  });

  describe('Stage 4.3.5 Batch D: Double Submission Guard & Client File Validation', () => {
    it('D2: guards against double submission via synchronous ref lock', async () => {
      let resolveApi;
      const apiPromise = new Promise((resolve) => {
        resolveApi = resolve;
      });
      api.post.mockReturnValue(apiPromise);

      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            form: { _id: 'form-submit-test', title: 'Submit Test' },
            questions: [
              { _id: 'q1', type: 'short_text', label: 'Feedback', required: false, order: 0 }
            ]
          }
        }
      });

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Submit Test')).toBeTruthy();
      });

      const formElement = document.querySelector('form');

      // Dispatch rapid double submission
      fireEvent.submit(formElement);
      fireEvent.submit(formElement);

      // Verify api.post was called only once despite rapid multi-submission
      expect(api.post).toHaveBeenCalledTimes(1);

      // Resolve API
      resolveApi({ data: { success: true } });
      await waitFor(() => {
        expect(screen.getByText('Thank You!')).toBeTruthy();
      });
    });

    it('D5: validates file input accept attribute and enforces 5MB client-side limit', async () => {
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            form: { _id: 'form-file-test', title: 'File Upload Form' },
            questions: [{ _id: 'q-file', type: 'file', label: 'Resume', required: false, order: 0 }]
          }
        }
      });

      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Resume')).toBeTruthy();
      });

      const fileInput = document.querySelector('input[type="file"]');
      expect(fileInput).toBeTruthy();
      expect(fileInput.getAttribute('accept')).toContain('image/jpeg');
      expect(fileInput.getAttribute('accept')).toContain('application/pdf');

      // Upload oversized file (> 5MB)
      const oversizedFile = new File(['x'.repeat(100)], 'huge.pdf', { type: 'application/pdf' });
      Object.defineProperty(oversizedFile, 'size', { value: 6 * 1024 * 1024 });

      fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

      await waitFor(() => {
        expect(screen.getByText(/exceeds maximum allowed size of 5MB/i)).toBeTruthy();
      });

      // Submit form while oversized file error is active
      const formElement = document.querySelector('form');
      fireEvent.submit(formElement);

      // Verify api.post was NOT called
      expect(api.post).not.toHaveBeenCalled();
    });

    it('retains the same Idempotency-Key across retries of the same submission', async () => {
      api.get.mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            form: { _id: 'form-idem-test', title: 'Idempotency Form' },
            questions: [{ _id: 'q1', type: 'short_text', label: 'Name', required: true, order: 0 }]
          }
        }
      });

      // First submit attempt fails with network error; retry succeeds
      api.post
        .mockRejectedValueOnce({ response: { data: { message: 'Network Timeout' } } })
        .mockResolvedValueOnce({ data: { success: true } });

      renderComponent('form-idem-test');

      await waitFor(() => {
        expect(screen.getByText('Idempotency Form')).toBeTruthy();
      });

      // Fill question
      const input = screen.getByPlaceholderText('Your answer');
      fireEvent.change(input, { target: { value: 'Jane Doe' } });

      const submitButton = screen.getByRole('button', { name: /submit response/i });

      // First submit attempt
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText('Network Timeout')).toBeTruthy();
      });

      expect(api.post).toHaveBeenCalledTimes(1);
      const firstCallHeaders = api.post.mock.calls[0][2]?.headers || {};
      const firstKey = firstCallHeaders['Idempotency-Key'];
      expect(firstKey).toBeTruthy();

      // User clicks Submit Response again without changing answer (retry)
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText('Thank You!')).toBeTruthy();
      });

      expect(api.post).toHaveBeenCalledTimes(2);
      const secondCallHeaders = api.post.mock.calls[1][2]?.headers || {};
      const secondKey = secondCallHeaders['Idempotency-Key'];

      // The same idempotency key was retained across retries
      expect(secondKey).toBe(firstKey);
    });
  });
});

describe('M4 Client-Side Validation & Accessible Field-Level Errors', () => {
  it('validates numeric min/max, zero, and empty optional fields', () => {
    const q = {
      _id: 'n1',
      type: 'number',
      label: 'Age',
      required: false,
      validation: { min: 0, max: 120 }
    };
    expect(validateQuestionAnswer(q, '')).toBeNull();
    expect(validateQuestionAnswer(q, '0')).toBeNull();
    expect(validateQuestionAnswer(q, 0)).toBeNull();
    expect(validateQuestionAnswer(q, '-1')).toBe('Must be at least 0.');
    expect(validateQuestionAnswer(q, '121')).toBe('Must be at most 120.');
  });

  it('validates text minLength, maxLength, pattern, and malformed regex safely', () => {
    const q = {
      _id: 't1',
      type: 'short_text',
      label: 'Code',
      required: true,
      validation: { minLength: 3, maxLength: 6, pattern: '^[A-Z]+$' }
    };
    expect(validateQuestionAnswer(q, '   ')).toBe('Please answer: Code');
    expect(validateQuestionAnswer(q, 'AB')).toBe('Must be at least 3 characters.');
    expect(validateQuestionAnswer(q, 'ABCDEFG')).toBe('Must be at most 6 characters.');
    expect(validateQuestionAnswer(q, 'ab1')).toBe('Value does not match the required format.');
    expect(validateQuestionAnswer(q, 'ABCD')).toBeNull();

    const badRegexQ = { ...q, validation: { pattern: '[unclosed' } };
    expect(validateQuestionAnswer(badRegexQ, 'anything')).toBe(
      'Invalid validation pattern configured.'
    );
  });

  it('renders accessible field-level errors, blocks submit, and clears on correction', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: { _id: 'f-m4', title: 'M4 Validation Form', description: '' },
          questions: [
            {
              _id: 'q-age',
              type: 'number',
              label: 'Age',
              required: true,
              validation: { min: 18, max: 99 }
            }
          ]
        }
      }
    });
    api.post.mockResolvedValueOnce({ data: { success: true } });

    render(
      <MemoryRouter initialEntries={['/form/f-m4']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('M4 Validation Form')).toBeTruthy());

    const input = screen.getByLabelText(/Age/);
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /submit response/i }));

    await waitFor(() => {
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('question-error-q-age');
      expect(document.getElementById('question-error-q-age')?.textContent).toBe(
        'Must be at least 18.'
      );
    });
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '25' } });
    await waitFor(() => {
      expect(input.getAttribute('aria-invalid')).toBeNull();
      expect(document.getElementById('question-error-q-age')).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /submit response/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  });

  it('M13: renders custom confirmation message, unavailable state, and owner Draft Preview banner', async () => {
    // 1. Custom confirmation message
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'f1',
            title: 'Custom Form',
            isAcceptingResponses: true,
            settings: {
              confirmationTitle: 'We got it!',
              confirmationMessage: 'Our team will reply soon.'
            }
          },
          questions: [{ _id: 'q1', type: 'short_text', label: 'Name', required: false }]
        }
      }
    });
    api.post.mockResolvedValueOnce({ data: { success: true } });

    render(
      <MemoryRouter initialEntries={['/form/f1']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Custom Form')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /submit response/i }));
    await waitFor(() => {
      expect(screen.getByText('We got it!')).toBeTruthy();
      expect(screen.getByText('Our team will reply soon.')).toBeTruthy();
    });

    // 2. Owner Draft Preview disables submission
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: { _id: 'f2', title: 'Draft Form', status: 'draft' },
          questions: []
        }
      }
    });

    render(
      <MemoryRouter initialEntries={['/form/f2?preview=true']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Draft Preview');
      expect(
        screen.getByRole('button', { name: /Submission Disabled in Draft Preview/i }).disabled
      ).toBe(true);
    });
  });

  it('M13.1: renders unavailable states (NOT_OPEN_YET, SCHEDULE_CLOSED, MAX_RESPONSES_REACHED) without submit controls', async () => {
    // 1. NOT_OPEN_YET
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'f3',
            title: 'Future Form',
            isAcceptingResponses: false,
            unavailableReason: 'NOT_OPEN_YET',
            settings: {}
          },
          questions: []
        }
      }
    });
    render(
      <MemoryRouter initialEntries={['/form/f3']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('This form is not open yet.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /submit response/i })).toBeNull();
    });

    // 2. SCHEDULE_CLOSED with custom closedMessage
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'f4',
            title: 'Closed Form',
            isAcceptingResponses: false,
            unavailableReason: 'SCHEDULE_CLOSED',
            settings: { closedMessage: 'Applications closed for 2026.' }
          },
          questions: []
        }
      }
    });
    render(
      <MemoryRouter initialEntries={['/form/f4']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('Applications closed for 2026.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /submit response/i })).toBeNull();
    });

    // 3. MAX_RESPONSES_REACHED with default closed message
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'f5',
            title: 'Full Form',
            isAcceptingResponses: false,
            unavailableReason: 'MAX_RESPONSES_REACHED'
          },
          questions: []
        }
      }
    });
    render(
      <MemoryRouter initialEntries={['/form/f5']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('This form is no longer accepting responses.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /submit response/i })).toBeNull();
    });
  });

  it('M19: binds id, aria-invalid, aria-describedby on dropdown/date/file and routes file size errors to fieldErrors', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: { _id: 'f-m19', title: 'M19 A11y Form', status: 'published' },
          questions: [
            {
              _id: 'q-drop',
              type: 'dropdown',
              label: 'Role',
              required: true,
              options: ['Dev', 'PM']
            },
            { _id: 'q-date', type: 'date', label: 'Start Date', required: true },
            { _id: 'q-file', type: 'file', label: 'Resume', required: false }
          ]
        }
      }
    });

    render(
      <MemoryRouter initialEntries={['/form/f-m19']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    const dropdown = await screen.findByLabelText(/Role/);
    const dateInput = screen.getByLabelText(/Start Date/);
    const fileInput = screen.getByLabelText(/Resume/);

    expect(dropdown.id).toBe('question-q-drop');
    expect(dateInput.id).toBe('question-q-date');
    expect(fileInput.id).toBe('question-q-file');

    // Oversized file sets fieldErrors[q-file], NOT global error
    const bigFile = new File([new Uint8Array(6 * 1024 * 1024)], 'big.pdf', {
      type: 'application/pdf'
    });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });

    await waitFor(() => {
      expect(fileInput.getAttribute('aria-invalid')).toBe('true');
      expect(fileInput.getAttribute('aria-describedby')).toBe('question-error-q-file');
      expect(screen.getByText(/exceeds maximum allowed size of 5MB/i)).toBeTruthy();
    });

    // Valid file clears fieldErrors[q-file]
    const okFile = new File(['hello'], 'ok.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [okFile] } });

    await waitFor(() => {
      expect(fileInput.getAttribute('aria-invalid')).toBeNull();
      expect(screen.queryByText(/exceeds maximum allowed size of 5MB/i)).toBeNull();
    });
  });

  it('M23: renders semantic fieldset/legend groups with aria-invalid, aria-describedby, and error clearing for single_choice, multiple_choice, and rating', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'form-m23-1',
            title: 'Grouped Controls Form',
            status: 'published',
            isAcceptingResponses: true
          },
          questions: [
            {
              _id: 'q-sc',
              type: 'single_choice',
              label: 'Favorite Color',
              required: true,
              options: ['Red', 'Blue']
            },
            {
              _id: 'q-mc',
              type: 'multiple_choice',
              label: 'Hobbies',
              required: true,
              options: ['Reading', 'Coding', 'Music']
            },
            { _id: 'q-rat', type: 'rating', label: 'Satisfaction', required: true }
          ]
        }
      }
    });
    api.post.mockResolvedValueOnce({ data: { success: true } });

    render(
      <MemoryRouter initialEntries={['/form/form-m23-1']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    const scGroup = await screen.findByRole('group', { name: /Favorite Color/i });
    const mcGroup = screen.getByRole('group', { name: /Hobbies/i });
    const ratGroup = screen.getByRole('group', { name: /Satisfaction/i });

    expect(scGroup.tagName).toBe('FIELDSET');
    expect(mcGroup.tagName).toBe('FIELDSET');
    expect(ratGroup.tagName).toBe('FIELDSET');

    // Submit empty form -> all 3 groups marked invalid with aria-describedby
    fireEvent.submit(document.querySelector('form'));

    await waitFor(() => {
      expect(scGroup.getAttribute('aria-invalid')).toBe('true');
      expect(scGroup.getAttribute('aria-describedby')).toBe('question-error-q-sc');
      expect(mcGroup.getAttribute('aria-invalid')).toBe('true');
      expect(mcGroup.getAttribute('aria-describedby')).toBe('question-error-q-mc');
      expect(ratGroup.getAttribute('aria-invalid')).toBe('true');
      expect(ratGroup.getAttribute('aria-describedby')).toBe('question-error-q-rat');
    });

    // First invalid group (single_choice) receives focus on its first radio
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Red' }));

    // Select radio, independent checkboxes, and rating -> errors clear
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reading' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Music' }));
    fireEvent.click(screen.getByRole('button', { name: '4' }));

    await waitFor(() => {
      expect(scGroup.getAttribute('aria-invalid')).toBe('false');
      expect(mcGroup.getAttribute('aria-invalid')).toBe('false');
      expect(ratGroup.getAttribute('aria-invalid')).toBe('false');
    });

    // Submit -> payload format unchanged
    fireEvent.submit(document.querySelector('form'));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/api/responses/form-m23-1',
        {
          answers: [
            { questionId: 'q-sc', value: 'Blue' },
            { questionId: 'q-mc', value: ['Reading', 'Music'] },
            { questionId: 'q-rat', value: 4 }
          ]
        },
        expect.any(Object)
      );
    });
  });

  it('M23: focuses first invalid control in question order across grouped and non-grouped questions', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'form-m23-2',
            title: 'Mixed Order Form',
            status: 'published',
            isAcceptingResponses: true
          },
          questions: [
            {
              _id: 'q-mc',
              type: 'multiple_choice',
              label: 'Pick Any',
              required: true,
              options: ['Opt A', 'Opt B']
            },
            { _id: 'q-txt', type: 'short_text', label: 'Your Name', required: true }
          ]
        }
      }
    });

    render(
      <MemoryRouter initialEntries={['/form/form-m23-2']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByRole('group', { name: /Pick Any/i });
    fireEvent.submit(document.querySelector('form'));

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Opt A' }));
    });

    // Fix grouped control, leave short_text empty -> focus moves to short_text
    fireEvent.click(screen.getByRole('checkbox', { name: 'Opt B' }));
    fireEvent.submit(document.querySelector('form'));

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText(/Your Name/i));
    });
  });

  it('M23.1: supports keyboard selection on single_choice radios and rating buttons with aria-pressed and numeric payload', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'form-m231',
            title: 'Keyboard Form',
            status: 'published',
            isAcceptingResponses: true
          },
          questions: [
            {
              _id: 'q-sc',
              type: 'single_choice',
              label: 'Choice',
              required: true,
              options: ['Alpha', 'Beta']
            },
            { _id: 'q-rat', type: 'rating', label: 'Score', required: true }
          ]
        }
      }
    });
    api.post.mockResolvedValueOnce({ data: { success: true } });

    render(
      <MemoryRouter initialEntries={['/form/form-m231']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    const betaRadio = await screen.findByRole('radio', { name: 'Beta' });
    betaRadio.focus();
    fireEvent.keyDown(betaRadio, { key: ' ', code: 'Space' });
    fireEvent.click(betaRadio);
    expect(betaRadio.checked).toBe(true);
    expect(screen.getByRole('radio', { name: 'Alpha' }).checked).toBe(false);

    const rating3 = screen.getByRole('button', { name: '3' });
    rating3.focus();
    fireEvent.keyDown(rating3, { key: 'Enter', code: 'Enter' });
    fireEvent.click(rating3);
    expect(rating3.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '4' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.submit(document.querySelector('form'));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/api/responses/form-m231',
        {
          answers: [
            { questionId: 'q-sc', value: 'Beta' },
            { questionId: 'q-rat', value: 3 }
          ]
        },
        expect.any(Object)
      );
    });
  });

  it('M25: exposes sr-only (required) on non-grouped required fields and role="alert" on top-level validation error banner', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          form: {
            _id: 'form-m25',
            title: 'M25 Form',
            status: 'published',
            isAcceptingResponses: true
          },
          questions: [{ _id: 'q-short', type: 'short_text', label: 'Full Name', required: true }]
        }
      }
    });

    render(
      <MemoryRouter initialEntries={['/form/form-m25']}>
        <Routes>
          <Route path="/form/:id" element={<PublicForm />} />
        </Routes>
      </MemoryRouter>
    );

    const label = await screen.findByText(/Full Name/i);
    expect(label.textContent).toContain('(required)');

    fireEvent.submit(document.querySelector('form'));
    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('Please fix the highlighted errors before submitting.');
    });
  });
});
