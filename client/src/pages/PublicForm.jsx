import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../utils/api';
import { validateSafeRegexPattern } from '../utils/regexSafety';
import { getPublicFormThemeStyle } from '../utils/formTheme';
import Loader from '../components/Loader';
import { FiCheckCircle, FiAlertCircle } from 'react-icons/fi';

const generateIdempotencyKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export function validateQuestionAnswer(question, value) {
  const isText = question.type === 'short_text' || question.type === 'long_text';
  const isEmpty =
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0) ||
    (isText && typeof value === 'string' && value.trim() === '');

  if (isEmpty) {
    return question.required ? `Please answer: ${question.label}` : null;
  }

  const rules =
    question.validation && typeof question.validation === 'object' ? question.validation : {};

  if (question.type === 'number') {
    if (typeof value !== 'number' && typeof value !== 'string') {
      return 'Please enter a valid number.';
    }
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num) || String(value).trim() === '') {
      return 'Please enter a valid number.';
    }
    if (typeof rules.min === 'number' && Number.isFinite(rules.min) && num < rules.min) {
      return `Must be at least ${rules.min}.`;
    }
    if (typeof rules.max === 'number' && Number.isFinite(rules.max) && num > rules.max) {
      return `Must be at most ${rules.max}.`;
    }
    return null;
  }

  if (question.type === 'email') {
    const str = String(value);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
      return 'Please enter a valid email address.';
    }
  }

  if (isText || question.type === 'email') {
    const str = String(value);
    if (typeof rules.minLength === 'number' && str.length < rules.minLength) {
      return `Must be at least ${rules.minLength} characters.`;
    }
    if (typeof rules.maxLength === 'number' && str.length > rules.maxLength) {
      return `Must be at most ${rules.maxLength} characters.`;
    }
    if (isText && typeof rules.pattern === 'string' && rules.pattern.length > 0) {
      const patternCheck = validateSafeRegexPattern(rules.pattern);
      if (!patternCheck.valid) {
        return 'Invalid validation pattern configured.';
      }
      const regex = new RegExp(rules.pattern);
      if (!regex.test(str)) {
        return 'Value does not match the required format.';
      }
    }
    return null;
  }

  if ((question.type === 'file' || question.type === 'file_upload') && value instanceof File) {
    if (value.size > MAX_FILE_SIZE_BYTES) {
      return `File "${value.name}" exceeds maximum allowed size of 5MB`;
    }
  }

  return null;
}

const PublicForm = () => {
  const { id } = useParams();
  const [form, setForm] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef('');

  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [id]);

  const isQuestionVisible = (question) => {
    if (!question.visibilityRule || !question.visibilityRule.targetQuestionId) {
      return true;
    }
    const { targetQuestionId, operator, value } = question.visibilityRule;
    const targetAnswer = answers[targetQuestionId];

    if (targetAnswer === undefined || targetAnswer === null || targetAnswer === '') {
      return false;
    }

    switch (operator) {
      case 'equals':
        return String(targetAnswer) === String(value);
      case 'not_equals':
        return String(targetAnswer) !== String(value);
      case 'contains':
        if (Array.isArray(targetAnswer)) return targetAnswer.includes(value);
        return String(targetAnswer).includes(String(value));
      default:
        return true;
    }
  };

  const fetchForm = useCallback(async () => {
    try {
      const response = await api.get(`/api/forms/${id}`);
      if (response.data.success) {
        setForm(response.data.data.form);
        setQuestions(response.data.data.questions);
      }
    } catch (err) {
      setError('Form not found or not available');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line
    fetchForm();
  }, [fetchForm]);

  const handleAnswerChange = (questionId, value) => {
    idempotencyKeyRef.current = generateIdempotencyKey();
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value
    }));
    if (fieldErrors[questionId]) {
      const q = questions.find((item) => item._id === questionId);
      const nextMsg = q ? validateQuestionAnswer(q, value) : null;
      setFieldErrors((prev) => {
        const updated = { ...prev };
        if (nextMsg) updated[questionId] = nextMsg;
        else delete updated[questionId];
        return updated;
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current || submitting) {
      return;
    }
    setError('');

    const visibleQuestions = questions.filter(isQuestionVisible);
    const nextFieldErrors = {};
    let firstInvalidId = null;

    for (const q of visibleQuestions) {
      const msg = validateQuestionAnswer(q, answers[q._id]);
      if (msg) {
        nextFieldErrors[q._id] = msg;
        if (!firstInvalidId) firstInvalidId = q._id;
      }
    }

    if (firstInvalidId) {
      setFieldErrors(nextFieldErrors);
      setError('Please fix the highlighted errors before submitting.');
      const target = document.getElementById(`question-${firstInvalidId}`);
      if (target) {
        if (target.tagName === 'FIELDSET') {
          const focusable = target.querySelector(
            'input:not([disabled]):not([type="hidden"]), button:not([disabled]), select:not([disabled]), textarea:not([disabled])'
          );
          focusable?.focus();
        } else {
          target.focus();
        }
      }
      return;
    }

    setFieldErrors({});

    isSubmittingRef.current = true;
    setSubmitting(true);

    try {
      const formattedAnswers = Object.entries(answers)
        .filter(([qId]) => {
          const q = questions.find((question) => question._id === qId);
          return q && isQuestionVisible(q);
        })
        .map(([questionId, value]) => ({
          questionId,
          value
        }));

      const hasFiles = formattedAnswers.some((ans) => ans.value instanceof File);

      let response;
      if (hasFiles) {
        const formData = new FormData();

        // Strip out file objects from the JSON answers array to avoid sending empty {}
        const jsonAnswers = formattedAnswers.map((ans) => {
          if (ans.value instanceof File) {
            return { questionId: ans.questionId, value: null };
          }
          return ans;
        });

        formData.append('answers', JSON.stringify(jsonAnswers));

        formattedAnswers.forEach((ans) => {
          if (ans.value instanceof File) {
            formData.append(`file_${ans.questionId}`, ans.value);
          }
        });

        response = await api.post(`/api/responses/${id}`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Idempotency-Key': idempotencyKeyRef.current
          }
        });
      } else {
        response = await api.post(
          `/api/responses/${id}`,
          { answers: formattedAnswers },
          {
            headers: {
              'Idempotency-Key': idempotencyKeyRef.current
            }
          }
        );
      }

      if (response.data.success) {
        setSubmitted(true);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit response');
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const renderQuestion = (question) => {
    const questionId = question._id;
    const fieldError = fieldErrors[questionId];
    const ariaInvalid = fieldError ? 'true' : undefined;
    const ariaDescribedBy = fieldError ? `question-error-${questionId}` : undefined;

    switch (question.type) {
      case 'short_text':
        return (
          <input
            id={`question-${questionId}`}
            type="text"
            value={answers[questionId] || ''}
            onChange={(e) => handleAnswerChange(questionId, e.target.value)}
            required={question.required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            className="input"
            placeholder="Your answer"
          />
        );

      case 'long_text':
        return (
          <textarea
            id={`question-${questionId}`}
            value={answers[questionId] || ''}
            onChange={(e) => handleAnswerChange(questionId, e.target.value)}
            required={question.required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            rows={4}
            className="input"
            placeholder="Your answer"
          />
        );

      case 'number':
        return (
          <input
            id={`question-${questionId}`}
            type="number"
            value={answers[questionId] ?? ''}
            onChange={(e) => handleAnswerChange(questionId, e.target.value)}
            required={question.required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            className="input"
            placeholder="Your answer"
          />
        );

      case 'email':
        return (
          <input
            id={`question-${questionId}`}
            type="email"
            value={answers[questionId] || ''}
            onChange={(e) => handleAnswerChange(questionId, e.target.value)}
            required={question.required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            className="input"
            placeholder="Your answer"
          />
        );

      case 'single_choice':
        return (
          <div className="space-y-2">
            {(question.options || []).map((option, index) => (
              <label key={index} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={questionId}
                  value={option}
                  checked={answers[questionId] === option}
                  onChange={(e) => handleAnswerChange(questionId, e.target.value)}
                  required={question.required}
                  className="w-4 h-4"
                />
                <span>{option}</span>
              </label>
            ))}
          </div>
        );

      case 'multiple_choice':
      case 'checkbox':
        return (
          <div className="space-y-2">
            {(question.options || []).map((option, index) => (
              <label key={index} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  value={option}
                  checked={(answers[questionId] || []).includes(option)}
                  onChange={(e) => {
                    const current = answers[questionId] || [];
                    const newValue = e.target.checked
                      ? [...current, option]
                      : current.filter((v) => v !== option);
                    handleAnswerChange(questionId, newValue);
                  }}
                  className="w-4 h-4"
                />
                <span>{option}</span>
              </label>
            ))}
          </div>
        );

      case 'dropdown':
        return (
          <select
            id={`question-${questionId}`}
            value={answers[questionId] || ''}
            onChange={(e) => handleAnswerChange(questionId, e.target.value)}
            required={question.required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            className="input"
          >
            <option value="">Select an option</option>
            {(question.options || []).map((option, index) => (
              <option key={index} value={option}>
                {option}
              </option>
            ))}
          </select>
        );

      case 'rating':
        return (
          <div className="flex gap-3">
            {[1, 2, 3, 4, 5].map((rating) => (
              <button
                key={rating}
                type="button"
                aria-pressed={answers[questionId] === rating}
                onClick={() => handleAnswerChange(questionId, rating)}
                className={`w-12 h-12 rounded-xl border-2 font-bold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                  answers[questionId] === rating
                    ? 'border-gray-900 bg-gray-900 text-white dark:border-text-primary dark:bg-text-primary dark:text-surface-app shadow-md scale-105'
                    : 'border-gray-200 bg-transparent text-gray-700 dark:border-border-default dark:text-text-secondary hover:border-gray-400 dark:hover:border-border-strong hover:bg-gray-50 dark:hover:bg-surface-hover'
                }`}
              >
                {rating}
              </button>
            ))}
          </div>
        );

      case 'date':
        return (
          <input
            id={`question-${questionId}`}
            type="date"
            value={answers[questionId] || ''}
            onChange={(e) => handleAnswerChange(questionId, e.target.value)}
            required={question.required}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            className="input"
          />
        );

      case 'file':
      case 'file_upload':
        return (
          <input
            id={`question-${questionId}`}
            type="file"
            accept="image/jpeg,image/png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => {
              const file = e.target.files?.[0];
              handleAnswerChange(questionId, file);
              setFieldErrors((prev) => {
                const updated = { ...prev };
                if (file && file.size > MAX_FILE_SIZE_BYTES) {
                  updated[questionId] = `File "${file.name}" exceeds maximum allowed size of 5MB`;
                } else {
                  delete updated[questionId];
                }
                return updated;
              });
            }}
            required={question.required && !answers[questionId]}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            className="input file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-gray-100 dark:file:bg-surface-input file:text-black dark:file:text-text-primary"
          />
        );

      default:
        return null;
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }

  if (error && !form) {
    return (
      <div className="flex-1 flex items-center justify-center px-4 theme-transition">
        <div className="text-center card p-10 max-w-md w-full">
          <div className="bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6">
            <FiAlertCircle size={32} />
          </div>
          <h2 className="text-2xl font-bold mb-3">Oops!</h2>
          <p className="opacity-70">{error}</p>
          <Link to="/" className="btn btn-primary mt-6 inline-block">
            Go Home
          </Link>
        </div>
      </div>
    );
  }

  if (submitted) {
    const confirmationTitle = form?.settings?.confirmationTitle || 'Thank You!';
    const confirmationMessage =
      form?.settings?.confirmationMessage || 'Your response has been recorded successfully.';
    return (
      <div className="flex-1 flex items-center justify-center px-4 theme-transition">
        <div className="text-center card p-12 max-w-md w-full">
          <div className="bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
            <FiCheckCircle size={40} />
          </div>
          <h1 className="text-3xl font-bold mb-3">{confirmationTitle}</h1>
          <p className="opacity-70 text-lg">{confirmationMessage}</p>
        </div>
      </div>
    );
  }

  const isOwnerDraftPreview = Boolean(form?.status && form.status !== 'published');

  if (!isOwnerDraftPreview && form?.isAcceptingResponses === false) {
    const unavailableText =
      form.unavailableReason === 'NOT_OPEN_YET'
        ? 'This form is not open yet.'
        : form?.settings?.closedMessage || 'This form is no longer accepting responses.';
    return (
      <div className="flex-1 flex items-center justify-center px-4 theme-transition">
        <div className="text-center card p-12 max-w-md w-full">
          <h1 className="text-2xl font-bold mb-3">{form.title}</h1>
          <p className="opacity-75 text-base">{unavailableText}</p>
        </div>
      </div>
    );
  }

  const { safeTheme, themeStyle } = getPublicFormThemeStyle(form?.theme);

  return (
    <div
      className="flex-1 py-16 md:py-24 px-4 theme-transition"
      style={{
        ...themeStyle,
        backgroundColor: themeStyle['--form-bg'] || undefined
      }}
    >
      <div className="container mx-auto max-w-3xl">
        {isOwnerDraftPreview && (
          <div
            role="status"
            className="mb-6 p-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-sm font-medium"
          >
            Draft Preview — This form is currently {form.status} and is not accepting public
            submissions.
          </div>
        )}
        <div
          className={`card p-8 md:p-10 mb-8 border-t-8 border-t-gray-900 dark:border-t-text-primary`}
          style={{
            borderTopColor: themeStyle['--form-accent'] || undefined
          }}
        >
          {(safeTheme.logoUrl || safeTheme.headerText) && (
            <div className="flex items-center gap-3 mb-4">
              {safeTheme.logoUrl && (
                <img
                  src={safeTheme.logoUrl}
                  alt="Form logo"
                  className="h-10 w-10 object-contain rounded"
                />
              )}
              {safeTheme.headerText && (
                <p className="text-sm font-medium opacity-80">{safeTheme.headerText}</p>
              )}
            </div>
          )}
          <h1 className="text-3xl md:text-4xl font-extrabold mb-4">{form.title}</h1>
          {form.description && <p className="opacity-70 text-lg">{form.description}</p>}
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {error && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 border border-red-200 dark:border-red-800 flex items-center gap-3"
            >
              <FiAlertCircle className="w-5 h-5 flex-shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {questions.filter(isQuestionVisible).map((question) => {
            const isGrouped = ['single_choice', 'multiple_choice', 'checkbox', 'rating'].includes(
              question.type
            );
            const hasError = Boolean(fieldErrors[question._id]);
            const errorId = hasError ? `question-error-${question._id}` : undefined;

            return (
              <div key={question._id} className="card p-6 md:p-8">
                {isGrouped ? (
                  <fieldset
                    id={`question-${question._id}`}
                    aria-invalid={hasError ? 'true' : 'false'}
                    aria-describedby={errorId}
                    className="border-0 p-0 m-0 min-w-0"
                  >
                    <legend className="block w-full p-0 mb-5 font-semibold text-lg md:text-xl">
                      {question.label}
                      {question.required && (
                        <>
                          <span
                            className="text-red-600 dark:text-red-400 ml-1.5"
                            aria-hidden="true"
                          >
                            *
                          </span>
                          <span className="sr-only"> (required)</span>
                        </>
                      )}
                    </legend>
                    {renderQuestion(question)}
                  </fieldset>
                ) : (
                  <>
                    <label htmlFor={`question-${question._id}`} className="block mb-5">
                      <span className="font-semibold text-lg md:text-xl">
                        {question.label}
                        {question.required && (
                          <>
                            <span
                              className="text-red-600 dark:text-red-400 ml-1.5"
                              aria-hidden="true"
                            >
                              *
                            </span>
                            <span className="sr-only"> (required)</span>
                          </>
                        )}
                      </span>
                    </label>
                    {renderQuestion(question)}
                  </>
                )}
                {hasError && (
                  <p
                    id={`question-error-${question._id}`}
                    className="text-sm text-red-600 dark:text-red-400 mt-2"
                  >
                    {fieldErrors[question._id]}
                  </p>
                )}
              </div>
            );
          })}

          <div className="pt-4">
            <button
              type="submit"
              disabled={submitting || isOwnerDraftPreview}
              className="btn btn-lg w-full btn-primary"
              style={
                themeStyle['--form-accent']
                  ? {
                      backgroundColor: themeStyle['--form-accent'],
                      borderColor: themeStyle['--form-accent'],
                      color: themeStyle['--form-on-accent']
                    }
                  : undefined
              }
            >
              {isOwnerDraftPreview
                ? 'Submission Disabled in Draft Preview'
                : submitting
                  ? 'Submitting...'
                  : 'Submit Response'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PublicForm;
