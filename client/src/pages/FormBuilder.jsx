import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { DragDropContext, Draggable } from 'react-beautiful-dnd';
import { StrictModeDroppable } from '../components/StrictModeDroppable';
import {
  setCurrentForm,
  setQuestions,
  addQuestion,
  updateQuestion,
  removeQuestion,
  reorderQuestions,
  setLoading
} from '../store/formSlice';
import api from '../utils/api';
import {
  DEFAULT_FORM_THEME,
  isValidHexColor,
  isValidHttpsLogoUrl,
  sanitizeFormTheme,
  getPublicFormThemeStyle
} from '../utils/formTheme';
import {
  FiPlus,
  FiTrash2,
  FiMove,
  FiZap,
  FiArrowLeft,
  FiEye,
  FiShare2,
  FiBarChart2,
  FiSettings,
  FiGlobe
} from 'react-icons/fi';
import Loader from '../components/Loader';
import CustomSelect from '../components/CustomSelect';
import ConfirmDialog from '../components/ConfirmDialog';
import WebhookManager from '../components/WebhookManager';
import { useToast } from '../context/ToastContext';

const QUESTION_TYPES = [
  { value: 'short_text', label: 'Short Text' },
  { value: 'long_text', label: 'Long Text' },
  { value: 'number', label: 'Number' },
  { value: 'email', label: 'Email' },
  { value: 'single_choice', label: 'Single Choice' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'rating', label: 'Rating' },
  { value: 'date', label: 'Date' },
  { value: 'file', label: 'File Upload' }
];

const MAX_OCC_RETRIES = 3;

export const toLocalDateTimeInputValue = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const fromLocalDateTimeInputValue = (value) => {
  if (!value || typeof value !== 'string' || value.trim() === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
};

const FormBuilder = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const toast = useToast();
  const [pendingDeleteQuestionId, setPendingDeleteQuestionId] = useState(null);
  const [deletingQuestion, setDeletingQuestion] = useState(false);
  const { currentForm, questions, loading } = useSelector((state) => state.forms);
  const questionsRef = useRef(questions);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  const [formData, setFormData] = useState(() => ({
    title: currentForm?.title || '',
    description: currentForm?.description || '',
    status: currentForm?.status || 'draft'
  }));
  const formDataRef = useRef(formData);
  const lastSavedFormRef = useRef({
    title: currentForm?.title || '',
    description: currentForm?.description || '',
    status: currentForm?.status || 'draft'
  });
  const formUpdateSeqRef = useRef(0);
  const formPendingTimerRef = useRef(null);

  const [saveStatus, setSaveStatus] = useState('saved'); // 'saved' | 'saving' | 'error' | 'unsaved'
  const [showSettings, setShowSettings] = useState(false);
  const [showWebhooks, setShowWebhooks] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsData, setSettingsData] = useState({
    confirmationTitle: 'Response Submitted!',
    confirmationMessage: 'Thank you for completing this form. Your response has been recorded.',
    maxResponses: '',
    opensAt: '',
    closesAt: '',
    closedMessage: 'This form is no longer accepting responses.',
    notifyOnSubmission: true,
    theme: { ...DEFAULT_FORM_THEME }
  });
  const questionVersionsRef = useRef({});
  const formVersionRef = useRef(undefined);
  const questionConflictRetriesRef = useRef({});
  const formConflictRetriesRef = useRef(0);
  const questionInFlightRef = useRef({});
  const formInFlightRef = useRef(false);
  const formPendingUpdatesRef = useRef({});
  const flushQuestionUpdateRef = useRef();
  const flushFormUpdateRef = useRef();

  const isMountedRef = useRef(true);
  const isUnmountingFlushRef = useRef(false);
  const activeFormIdRef = useRef(id);

  const statusUpdateSeqRef = useRef(0);
  const questionSeqRef = useRef({});
  const questionPendingTimersRef = useRef({});
  const questionPendingUpdatesRef = useRef({});
  const deletedQuestionsRef = useRef(new Set());

  const [addingQuestion, setAddingQuestion] = useState(false);
  const addingQuestionRef = useRef(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const aiLoadingRef = useRef(false);
  const [showImproveModal, setShowImproveModal] = useState(false);
  const [improveTarget, setImproveTarget] = useState(null);
  const [improvements, setImprovements] = useState(null);
  const [showConsultantModal, setShowConsultantModal] = useState(false);
  const [consultantData, setConsultantData] = useState(null);
  const [proposedQuestions, setProposedQuestions] = useState([]);
  const aiTopicInputRef = useRef(null);
  const aiModalPanelRef = useRef(null);
  const improveModalPanelRef = useRef(null);
  const consultantModalPanelRef = useRef(null);
  const lastFocusedBeforeModalRef = useRef(null);
  const wasAnyAIModalOpenRef = useRef(false);

  useEffect(() => {
    aiLoadingRef.current = aiLoading;
  }, [aiLoading]);

  useEffect(() => {
    const isAnyOpen = showAIModal || showImproveModal || showConsultantModal;
    if (isAnyOpen) {
      if (!wasAnyAIModalOpenRef.current) {
        lastFocusedBeforeModalRef.current = document.activeElement;
        wasAnyAIModalOpenRef.current = true;
      }
      if (showAIModal) {
        if (aiTopicInputRef.current) {
          aiTopicInputRef.current.focus();
        } else {
          aiModalPanelRef.current?.focus();
        }
      } else if (showImproveModal) {
        improveModalPanelRef.current?.focus();
      } else if (showConsultantModal) {
        consultantModalPanelRef.current?.focus();
      }

      const handleKeyDown = (e) => {
        if (e.key !== 'Escape' || aiLoadingRef.current) return;
        if (showAIModal) {
          setShowAIModal(false);
        } else if (showImproveModal) {
          setShowImproveModal(false);
          setImproveTarget(null);
          setImprovements(null);
        } else if (showConsultantModal) {
          setShowConsultantModal(false);
        }
      };
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    } else if (wasAnyAIModalOpenRef.current) {
      wasAnyAIModalOpenRef.current = false;
      lastFocusedBeforeModalRef.current?.focus?.();
    }
  }, [showAIModal, showImproveModal, showConsultantModal]);

  const checkIfAllSaved = useCallback(() => {
    const hasPendingQuestions = Object.values(questionPendingUpdatesRef.current).some(
      (u) => u && Object.keys(u).length > 0
    );
    const hasPendingForm = Object.keys(formPendingUpdatesRef.current).length > 0;
    const isQuestionInFlight = Object.values(questionInFlightRef.current).some(Boolean);
    const isFormInFlight = formInFlightRef.current;

    if (!hasPendingQuestions && !hasPendingForm && !isQuestionInFlight && !isFormInFlight) {
      setSaveStatus('saved');
    }
  }, []);

  const fetchFormData = useCallback(async () => {
    dispatch(setLoading(true));
    try {
      const response = await api.get(`/api/forms/${id}`);
      if (response?.data?.success && response.data?.data) {
        dispatch(setCurrentForm(response.data.data.form));
        dispatch(setQuestions(response.data.data.questions));
        const loadedForm = response.data.data.form;

        if (loadedForm?.version !== undefined) {
          formVersionRef.current = loadedForm.version;
        }

        if (loadedForm?.settings || loadedForm?.theme) {
          const s = loadedForm.settings || {};
          setSettingsData({
            confirmationTitle: s.confirmationTitle ?? 'Response Submitted!',
            confirmationMessage:
              s.confirmationMessage ??
              'Thank you for completing this form. Your response has been recorded.',
            maxResponses: s.maxResponses != null ? String(s.maxResponses) : '',
            opensAt: toLocalDateTimeInputValue(s.opensAt),
            closesAt: toLocalDateTimeInputValue(s.closesAt),
            closedMessage: s.closedMessage ?? 'This form is no longer accepting responses.',
            notifyOnSubmission: s.notifyOnSubmission !== false,
            theme: sanitizeFormTheme(loadedForm.theme)
          });
        }

        if (Array.isArray(response.data.data.questions)) {
          response.data.data.questions.forEach((q) => {
            if (q.version !== undefined) {
              questionVersionsRef.current[q._id] = q.version;
            }
          });
        }

        const newFormState = {
          title: loadedForm.title || '',
          description: loadedForm.description || '',
          status: loadedForm.status || 'draft'
        };
        setFormData((prev) => {
          if (!prev.title && !prev.description) {
            formDataRef.current = newFormState;
            lastSavedFormRef.current = { ...newFormState };
            return newFormState;
          }
          lastSavedFormRef.current = { ...newFormState };
          return prev;
        });
        setSaveStatus('saved');
      }
    } catch (err) {
      toast.error('Failed to load form');
      navigate('/dashboard');
    }
  }, [dispatch, id, navigate, toast]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      const hasPendingQuestions = Object.values(questionPendingUpdatesRef.current).some(
        (u) => u && Object.keys(u).length > 0
      );
      const hasPendingForm = Object.keys(formPendingUpdatesRef.current).length > 0;
      const isSaving =
        formInFlightRef.current || Object.values(questionInFlightRef.current).some(Boolean);

      if (hasPendingQuestions || hasPendingForm || isSaving) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const flushQuestionUpdate = useCallback(
    async (questionId, explicitSeq = null) => {
      if (
        (!isMountedRef.current && !isUnmountingFlushRef.current) ||
        activeFormIdRef.current !== id
      )
        return;
      if (deletedQuestionsRef.current.has(questionId)) return;

      if (questionPendingTimersRef.current[questionId]) {
        clearTimeout(questionPendingTimersRef.current[questionId]);
        delete questionPendingTimersRef.current[questionId];
      }

      if (questionInFlightRef.current[questionId]) {
        return;
      }

      const updates = questionPendingUpdatesRef.current[questionId];
      if (!updates || Object.keys(updates).length === 0) return;

      const payloadToSend = { ...updates };
      delete questionPendingUpdatesRef.current[questionId];

      const seq =
        explicitSeq !== null ? explicitSeq : (questionSeqRef.current[questionId] || 0) + 1;
      questionSeqRef.current[questionId] = seq;

      questionInFlightRef.current[questionId] = true;
      if (isMountedRef.current) {
        setSaveStatus('saving');
      }

      const qVersion = questionVersionsRef.current[questionId];
      const requestPayload = {
        ...payloadToSend,
        ...(qVersion !== undefined ? { version: qVersion } : {})
      };

      try {
        const response = await api.put(`/api/forms/${id}/questions/${questionId}`, requestPayload);
        questionInFlightRef.current[questionId] = false;

        if (
          (!isMountedRef.current && !isUnmountingFlushRef.current) ||
          activeFormIdRef.current !== id ||
          deletedQuestionsRef.current.has(questionId)
        ) {
          return;
        }

        if (response.data?.success && response.data?.data) {
          questionConflictRetriesRef.current[questionId] = 0;
          if (response.data.data.version !== undefined) {
            questionVersionsRef.current[questionId] = response.data.data.version;
          }

          const hasNewerPending = Boolean(
            questionPendingUpdatesRef.current[questionId] &&
            Object.keys(questionPendingUpdatesRef.current[questionId]).length > 0
          );

          if (isMountedRef.current && seq === questionSeqRef.current[questionId]) {
            const currentQ = questionsRef.current.find((q) => q._id === questionId);
            const mergedData = {
              ...response.data.data,
              order: currentQ ? currentQ.order : response.data.data.order
            };

            if (hasNewerPending) {
              Object.assign(mergedData, questionPendingUpdatesRef.current[questionId]);
            }

            dispatch(updateQuestion(mergedData));
          }

          if (hasNewerPending) {
            flushQuestionUpdateRef.current?.(questionId);
          } else if (isMountedRef.current) {
            checkIfAllSaved();
          }
        }
      } catch (err) {
        questionInFlightRef.current[questionId] = false;

        if (
          (!isMountedRef.current && !isUnmountingFlushRef.current) ||
          activeFormIdRef.current !== id ||
          deletedQuestionsRef.current.has(questionId)
        ) {
          return;
        }

        if (err.response?.status === 409) {
          const latestServerDoc = err.response.data?.data;
          if (latestServerDoc?.version !== undefined) {
            questionVersionsRef.current[questionId] = latestServerDoc.version;
          }

          questionPendingUpdatesRef.current[questionId] = {
            ...payloadToSend,
            ...(questionPendingUpdatesRef.current[questionId] || {})
          };

          if (isMountedRef.current && latestServerDoc) {
            const currentQ = questionsRef.current.find((q) => q._id === questionId);
            const userEdits = questionPendingUpdatesRef.current[questionId] || {};
            const reconciled = {
              ...latestServerDoc,
              order: currentQ ? currentQ.order : latestServerDoc.order,
              ...userEdits
            };
            dispatch(updateQuestion(reconciled));
          }

          const retries = (questionConflictRetriesRef.current[questionId] || 0) + 1;
          questionConflictRetriesRef.current[questionId] = retries;

          if (retries <= MAX_OCC_RETRIES) {
            flushQuestionUpdateRef.current?.(questionId);
            return;
          }

          if (isMountedRef.current) {
            setSaveStatus('error');
          }
          return;
        }

        questionPendingUpdatesRef.current[questionId] = {
          ...payloadToSend,
          ...(questionPendingUpdatesRef.current[questionId] || {})
        };

        if (isMountedRef.current) {
          setSaveStatus('error');
          toast.error(err.response?.data?.message || 'Failed to update question');
        }
      }
    },
    [id, dispatch, checkIfAllSaved, toast]
  );

  const flushAllPendingQuestionUpdates = useCallback(async () => {
    const pendingIds = Object.keys(questionPendingUpdatesRef.current);
    return Promise.all(
      pendingIds.map((qId) => {
        if (questionPendingTimersRef.current[qId]) {
          clearTimeout(questionPendingTimersRef.current[qId]);
          delete questionPendingTimersRef.current[qId];
        }
        return flushQuestionUpdate(qId);
      })
    );
  }, [flushQuestionUpdate]);

  const flushFormUpdate = useCallback(async () => {
    if ((!isMountedRef.current && !isUnmountingFlushRef.current) || activeFormIdRef.current !== id)
      return;
    if (formPendingTimerRef.current) {
      clearTimeout(formPendingTimerRef.current);
      formPendingTimerRef.current = null;
    }

    if (formInFlightRef.current) return;

    const currentTitle =
      formPendingUpdatesRef.current.title !== undefined
        ? formPendingUpdatesRef.current.title
        : formDataRef.current.title;
    const currentDesc =
      formPendingUpdatesRef.current.description !== undefined
        ? formPendingUpdatesRef.current.description
        : formDataRef.current.description;

    if (
      currentTitle === lastSavedFormRef.current.title &&
      currentDesc === lastSavedFormRef.current.description &&
      Object.keys(formPendingUpdatesRef.current).length === 0
    ) {
      return;
    }

    formPendingUpdatesRef.current = {};
    formInFlightRef.current = true;
    if (isMountedRef.current) {
      setSaveStatus('saving');
    }

    const currentSeq = ++formUpdateSeqRef.current;
    const requestPayload = {
      title: currentTitle,
      description: currentDesc,
      ...(formVersionRef.current !== undefined ? { version: formVersionRef.current } : {})
    };

    try {
      const response = await api.put(`/api/forms/${id}`, requestPayload);
      formInFlightRef.current = false;

      if (
        (isMountedRef.current || isUnmountingFlushRef.current) &&
        activeFormIdRef.current === id &&
        currentSeq === formUpdateSeqRef.current
      ) {
        if (response.data?.success) {
          formConflictRetriesRef.current = 0;
          if (response.data.data?.version !== undefined) {
            formVersionRef.current = response.data.data.version;
          }
          if (response.data.data?.title !== undefined) {
            lastSavedFormRef.current.title = response.data.data.title;
          } else {
            lastSavedFormRef.current.title = currentTitle;
          }
          if (response.data.data?.description !== undefined) {
            lastSavedFormRef.current.description = response.data.data.description;
          } else {
            lastSavedFormRef.current.description = currentDesc;
          }
          if (isMountedRef.current && response.data.data) {
            dispatch(setCurrentForm(response.data.data));
          }

          const hasNewer = Object.keys(formPendingUpdatesRef.current).length > 0;
          if (hasNewer) {
            flushFormUpdateRef.current?.();
          } else if (isMountedRef.current) {
            checkIfAllSaved();
          }
        }
      }
    } catch (err) {
      formInFlightRef.current = false;

      if (
        (isMountedRef.current || isUnmountingFlushRef.current) &&
        activeFormIdRef.current === id &&
        currentSeq === formUpdateSeqRef.current
      ) {
        if (err.response?.status === 409) {
          const latestDoc = err.response.data?.data;
          if (latestDoc?.version !== undefined) {
            formVersionRef.current = latestDoc.version;
          }

          const pendingEdits = {
            ...(currentTitle !== lastSavedFormRef.current.title ? { title: currentTitle } : {}),
            ...(currentDesc !== lastSavedFormRef.current.description
              ? { description: currentDesc }
              : {}),
            ...formPendingUpdatesRef.current
          };
          formPendingUpdatesRef.current = pendingEdits;

          if (latestDoc && isMountedRef.current) {
            const reconciledForm = {
              ...latestDoc,
              ...formDataRef.current,
              ...pendingEdits
            };
            formDataRef.current = {
              title: reconciledForm.title || '',
              description: reconciledForm.description || '',
              status: reconciledForm.status || 'draft'
            };
            setFormData(formDataRef.current);
            dispatch(setCurrentForm(reconciledForm));
            if (!pendingEdits.title && latestDoc.title !== undefined) {
              lastSavedFormRef.current.title = latestDoc.title;
            }
            if (!pendingEdits.description && latestDoc.description !== undefined) {
              lastSavedFormRef.current.description = latestDoc.description;
            }
          }

          const retries = (formConflictRetriesRef.current || 0) + 1;
          formConflictRetriesRef.current = retries;

          if (retries <= MAX_OCC_RETRIES) {
            flushFormUpdateRef.current?.();
            return;
          }

          setSaveStatus('error');
          return;
        }

        formPendingUpdatesRef.current = {
          title: currentTitle,
          description: currentDesc,
          ...formPendingUpdatesRef.current
        };

        setSaveStatus('error');
        toast.error(err.response?.data?.message || 'Failed to update form');
      }
    }
  }, [id, dispatch, checkIfAllSaved]);

  useEffect(() => {
    flushQuestionUpdateRef.current = flushQuestionUpdate;
    flushFormUpdateRef.current = flushFormUpdate;
  }, [flushQuestionUpdate, flushFormUpdate]);

  useEffect(() => {
    isMountedRef.current = true;
    isUnmountingFlushRef.current = false;
    activeFormIdRef.current = id;
    deletedQuestionsRef.current.clear();
    questionSeqRef.current = {};
    questionPendingUpdatesRef.current = {};
    questionVersionsRef.current = {};
    questionInFlightRef.current = {};
    questionConflictRetriesRef.current = {};
    formConflictRetriesRef.current = 0;
    formInFlightRef.current = false;
    formPendingUpdatesRef.current = {};
    formVersionRef.current = undefined;

    // Clear any timers from a previous form or mount
    Object.values(questionPendingTimersRef.current).forEach(clearTimeout);
    questionPendingTimersRef.current = {};
    if (formPendingTimerRef.current) {
      clearTimeout(formPendingTimerRef.current);
      formPendingTimerRef.current = null;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchFormData();

    return () => {
      isUnmountingFlushRef.current = true;
      // Best-effort flush for any pending edits before unmounting
      flushAllPendingQuestionUpdates();
      flushFormUpdate();

      isMountedRef.current = false;
      Object.values(questionPendingTimersRef.current).forEach(clearTimeout);
      questionPendingTimersRef.current = {};
      if (formPendingTimerRef.current) {
        clearTimeout(formPendingTimerRef.current);
        formPendingTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleFormTextChange = (field, val) => {
    formDataRef.current = {
      ...formDataRef.current,
      [field]: val
    };
    setFormData(formDataRef.current);

    formPendingUpdatesRef.current = {
      ...formPendingUpdatesRef.current,
      [field]: val
    };

    setSaveStatus('unsaved');

    if (formPendingTimerRef.current) {
      clearTimeout(formPendingTimerRef.current);
    }
    formPendingTimerRef.current = setTimeout(() => {
      flushFormUpdate();
    }, 400);
  };

  const handleFormBlur = () => {
    if (formPendingTimerRef.current) {
      clearTimeout(formPendingTimerRef.current);
      formPendingTimerRef.current = null;
      flushFormUpdate();
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (!newStatus || newStatus === formData.status) return;

    if (formPendingTimerRef.current) {
      clearTimeout(formPendingTimerRef.current);
      formPendingTimerRef.current = null;
      await flushFormUpdate();
    }

    const previousStatus = formData.status;
    const currentSeq = ++statusUpdateSeqRef.current;

    setFormData((prev) => {
      const updated = { ...prev, status: newStatus };
      formDataRef.current = updated;
      return updated;
    });

    const requestPayload = {
      status: newStatus,
      ...(formVersionRef.current !== undefined ? { version: formVersionRef.current } : {})
    };

    try {
      const response = await api.put(`/api/forms/${id}`, requestPayload);
      if (currentSeq === statusUpdateSeqRef.current) {
        if (response.data?.success && response.data?.data) {
          if (response.data.data.version !== undefined) {
            formVersionRef.current = response.data.data.version;
          }
          dispatch(setCurrentForm(response.data.data));
          setFormData((prev) => {
            const updated = {
              ...prev,
              status: response.data.data.status || newStatus
            };
            formDataRef.current = updated;
            return updated;
          });
          lastSavedFormRef.current.status = response.data.data.status || newStatus;
        }
      }
    } catch (err) {
      if (currentSeq === statusUpdateSeqRef.current) {
        setFormData((prev) => {
          const reverted = { ...prev, status: previousStatus };
          formDataRef.current = reverted;
          return reverted;
        });
        toast.error(err.response?.data?.message || 'Failed to update form status');
      }
    }
  };

  const handleDebouncedQuestionUpdate = useCallback(
    (questionId, updates) => {
      if (deletedQuestionsRef.current.has(questionId)) return;

      // Optimistic update in Redux for immediate UI responsiveness
      dispatch(updateQuestion({ _id: questionId, ...updates }));

      // Accumulate pending updates
      questionPendingUpdatesRef.current[questionId] = {
        ...(questionPendingUpdatesRef.current[questionId] || {}),
        ...updates
      };

      setSaveStatus('unsaved');

      // Increment sequence number
      const seq = (questionSeqRef.current[questionId] || 0) + 1;
      questionSeqRef.current[questionId] = seq;

      // Schedule debounced flush
      if (questionPendingTimersRef.current[questionId]) {
        clearTimeout(questionPendingTimersRef.current[questionId]);
      }
      questionPendingTimersRef.current[questionId] = setTimeout(() => {
        flushQuestionUpdate(questionId, seq);
      }, 300);
    },
    [dispatch, flushQuestionUpdate]
  );

  const handleImmediateQuestionUpdate = useCallback(
    async (questionId, updates) => {
      if (deletedQuestionsRef.current.has(questionId)) return;

      // Clear any pending debounce timer
      if (questionPendingTimersRef.current[questionId]) {
        clearTimeout(questionPendingTimersRef.current[questionId]);
        delete questionPendingTimersRef.current[questionId];
      }

      // Merge with any existing pending updates
      const combinedUpdates = {
        ...(questionPendingUpdatesRef.current[questionId] || {}),
        ...updates
      };
      delete questionPendingUpdatesRef.current[questionId];

      // Optimistic Redux update
      dispatch(updateQuestion({ _id: questionId, ...combinedUpdates }));

      // Increment sequence
      const seq = (questionSeqRef.current[questionId] || 0) + 1;
      questionSeqRef.current[questionId] = seq;

      questionInFlightRef.current[questionId] = true;
      setSaveStatus('saving');

      const qVersion = questionVersionsRef.current[questionId];
      const requestPayload = {
        ...combinedUpdates,
        ...(qVersion !== undefined ? { version: qVersion } : {})
      };

      try {
        const response = await api.put(`/api/forms/${id}/questions/${questionId}`, requestPayload);
        questionInFlightRef.current[questionId] = false;

        if (
          isMountedRef.current &&
          activeFormIdRef.current === id &&
          !deletedQuestionsRef.current.has(questionId) &&
          seq === questionSeqRef.current[questionId]
        ) {
          if (response.data?.success && response.data?.data) {
            questionConflictRetriesRef.current[questionId] = 0;
            if (response.data.data.version !== undefined) {
              questionVersionsRef.current[questionId] = response.data.data.version;
            }

            const hasNewerPending = Boolean(
              questionPendingUpdatesRef.current[questionId] &&
              Object.keys(questionPendingUpdatesRef.current[questionId]).length > 0
            );

            const currentQ = questionsRef.current.find((q) => q._id === questionId);
            const mergedData = {
              ...response.data.data,
              order: currentQ ? currentQ.order : response.data.data.order
            };

            if (hasNewerPending) {
              Object.assign(mergedData, questionPendingUpdatesRef.current[questionId]);
            }

            dispatch(updateQuestion(mergedData));

            if (hasNewerPending) {
              flushQuestionUpdate(questionId);
            } else {
              checkIfAllSaved();
            }
          }
        }
      } catch (err) {
        questionInFlightRef.current[questionId] = false;

        if (
          isMountedRef.current &&
          activeFormIdRef.current === id &&
          !deletedQuestionsRef.current.has(questionId) &&
          seq === questionSeqRef.current[questionId]
        ) {
          if (err.response?.status === 409) {
            const latestServerDoc = err.response.data?.data;
            if (latestServerDoc?.version !== undefined) {
              questionVersionsRef.current[questionId] = latestServerDoc.version;
            }

            questionPendingUpdatesRef.current[questionId] = {
              ...combinedUpdates,
              ...(questionPendingUpdatesRef.current[questionId] || {})
            };

            if (latestServerDoc) {
              const currentQ = questionsRef.current.find((q) => q._id === questionId);
              const userEdits = questionPendingUpdatesRef.current[questionId] || {};
              const reconciled = {
                ...latestServerDoc,
                order: currentQ ? currentQ.order : latestServerDoc.order,
                ...userEdits
              };
              dispatch(updateQuestion(reconciled));
            }

            const retries = (questionConflictRetriesRef.current[questionId] || 0) + 1;
            questionConflictRetriesRef.current[questionId] = retries;

            if (retries <= MAX_OCC_RETRIES) {
              flushQuestionUpdate(questionId);
              return;
            }

            setSaveStatus('error');
            return;
          }

          questionPendingUpdatesRef.current[questionId] = {
            ...combinedUpdates,
            ...(questionPendingUpdatesRef.current[questionId] || {})
          };

          setSaveStatus('error');
          toast.error(err.response?.data?.message || 'Failed to update question');
        }
      }
    },
    [id, dispatch, flushQuestionUpdate, checkIfAllSaved, toast]
  );

  const handleRetry = useCallback(() => {
    questionConflictRetriesRef.current = {};
    formConflictRetriesRef.current = 0;
    setSaveStatus('saving');
    flushAllPendingQuestionUpdates();
    flushFormUpdate();
  }, [flushAllPendingQuestionUpdates, flushFormUpdate]);

  const handleAddQuestion = async (questionData = null) => {
    if (addingQuestionRef.current) return;
    addingQuestionRef.current = true;
    setAddingQuestion(true);
    try {
      await flushAllPendingQuestionUpdates();

      const newQuestion = questionData || {
        type: 'short_text',
        label: 'Untitled Question',
        required: false,
        options: []
      };

      const response = await api.post(`/api/forms/${id}/questions`, newQuestion);
      if (response.data.success) {
        const createdQ = response.data.data;
        if (createdQ?._id) {
          questionVersionsRef.current[createdQ._id] =
            createdQ.version !== undefined ? createdQ.version : 0;
        }
        dispatch(addQuestion(createdQ));
      }
    } catch (err) {
      toast.error('Failed to add question');
    } finally {
      addingQuestionRef.current = false;
      setAddingQuestion(false);
    }
  };

  const handleDeleteQuestion = (questionId) => {
    setPendingDeleteQuestionId(questionId);
  };

  const confirmDeleteQuestion = async () => {
    const questionId = pendingDeleteQuestionId;
    if (!questionId || deletingQuestion || deletedQuestionsRef.current.has(questionId)) return;
    setDeletingQuestion(true);

    // Cancel pending timers and delete pending updates for questionId
    if (questionPendingTimersRef.current[questionId]) {
      clearTimeout(questionPendingTimersRef.current[questionId]);
      delete questionPendingTimersRef.current[questionId];
    }
    delete questionPendingUpdatesRef.current[questionId];
    delete questionConflictRetriesRef.current[questionId];

    // Mark as deleted so in-flight updates are ignored
    deletedQuestionsRef.current.add(questionId);
    questionSeqRef.current[questionId] = (questionSeqRef.current[questionId] || 0) + 1;

    try {
      await api.delete(`/api/forms/${id}/questions/${questionId}`);
      dispatch(removeQuestion(questionId));
      toast.success('Question deleted');
      setPendingDeleteQuestionId(null);
    } catch (err) {
      deletedQuestionsRef.current.delete(questionId);
      toast.error('Failed to delete question');
    } finally {
      setDeletingQuestion(false);
    }
  };

  const handleDragEnd = async (result) => {
    if (!result.destination) return;

    const items = Array.from(questions);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);

    // Update local state immediately
    dispatch(reorderQuestions(items));

    // Flush pending question updates so latest labels/options are saved
    await flushAllPendingQuestionUpdates();

    // Update server
    try {
      const questionOrders = items.map((q, index) => ({
        questionId: q._id,
        order: index
      }));
      await api.put(`/api/forms/${id}/questions/reorder`, { questionOrders });
    } catch (err) {
      toast.error('Failed to reorder questions');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchFormData(); // Revert on error
    }
  };

  const handleAISuggest = async () => {
    if (!aiTopic.trim()) {
      toast.warning('Please enter a topic');
      return;
    }

    setAiLoading(true);
    setProposedQuestions([]);
    try {
      const response = await api.post('/api/ai/questions/generate', { topic: aiTopic, formId: id });
      if (response.data.success) {
        setProposedQuestions(response.data.data);
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'AI generation failed. Please check your API key.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const acceptProposedQuestions = async () => {
    setAiLoading(true);
    try {
      for (const suggestion of proposedQuestions) {
        await handleAddQuestion(suggestion);
      }
      setShowAIModal(false);
      setAiTopic('');
      setProposedQuestions([]);
    } catch (err) {
      toast.error('Failed to accept proposed questions');
    } finally {
      setAiLoading(false);
    }
  };

  const rejectProposedQuestions = () => {
    setProposedQuestions([]);
    setAiTopic('');
    setShowAIModal(false);
  };

  const handleImproveWording = async (type, text, questionId = null) => {
    setImproveTarget({ type, id: questionId, text });
    setShowImproveModal(true);
    setAiLoading(true);
    setImprovements(null);

    try {
      const response = await api.post('/api/ai/writing/improve', {
        text,
        contentType: type
      });
      if (response.data.success) {
        setImprovements(response.data.data);
      }
    } catch (err) {
      toast.error('Failed to improve writing');
      setShowImproveModal(false);
    } finally {
      setAiLoading(false);
    }
  };

  const applyImprovement = async () => {
    if (!improvements) return;

    const newText = improvements.improvedText;
    if (improveTarget.type === 'question') {
      await handleImmediateQuestionUpdate(improveTarget.id, { label: newText });
    } else if (improveTarget.type === 'title') {
      if (formPendingTimerRef.current) {
        clearTimeout(formPendingTimerRef.current);
        formPendingTimerRef.current = null;
      }
      formDataRef.current = {
        ...formDataRef.current,
        title: newText
      };
      setFormData(formDataRef.current);
      formPendingUpdatesRef.current = {
        ...formPendingUpdatesRef.current,
        title: newText
      };
      await flushFormUpdate();
    } else if (improveTarget.type === 'description') {
      if (formPendingTimerRef.current) {
        clearTimeout(formPendingTimerRef.current);
        formPendingTimerRef.current = null;
      }
      formDataRef.current = {
        ...formDataRef.current,
        description: newText
      };
      setFormData(formDataRef.current);
      formPendingUpdatesRef.current = {
        ...formPendingUpdatesRef.current,
        description: newText
      };
      await flushFormUpdate();
    }

    setShowImproveModal(false);
    setImproveTarget(null);
    setImprovements(null);
  };

  const handleConsultant = async () => {
    setShowConsultantModal(true);
    setAiLoading(true);
    try {
      const response = await api.post(`/api/ai/consultant/${id}`);
      if (response.data.success) {
        setConsultantData(response.data.data);
      }
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to run consultant');
      setShowConsultantModal(false);
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (formData.status !== 'published') {
      toast.error(
        formData.status === 'draft'
          ? 'Form is currently a draft. Publish it before sharing.'
          : 'Form is closed and not accepting responses.'
      );
      return;
    }
    const shareUrl = `${window.location.origin}/form/${id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Share link copied to clipboard');
    } catch {
      toast.error('Failed to copy link');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (savingSettings) return;
    setSettingsError('');

    let parsedMax = null;
    if (settingsData.maxResponses !== '') {
      const n = Number(settingsData.maxResponses);
      if (!Number.isInteger(n) || n < 1) {
        setSettingsError('Maximum responses must be a positive whole number (at least 1).');
        return;
      }
      parsedMax = n;
    }

    const opensAtIso = fromLocalDateTimeInputValue(settingsData.opensAt);
    const closesAtIso = fromLocalDateTimeInputValue(settingsData.closesAt);
    if (opensAtIso && closesAtIso && new Date(opensAtIso) >= new Date(closesAtIso)) {
      setSettingsError('Opening date/time must be earlier than closing date/time.');
      return;
    }

    const themeInput = settingsData.theme || DEFAULT_FORM_THEME;
    if (themeInput.accentColor && !isValidHexColor(themeInput.accentColor)) {
      setSettingsError('Accent color must be a valid 6-digit hex color (e.g. #111827).');
      return;
    }
    if (themeInput.backgroundColor && !isValidHexColor(themeInput.backgroundColor)) {
      setSettingsError('Background color must be a valid 6-digit hex color (e.g. #f9fafb).');
      return;
    }
    if (themeInput.logoUrl && !isValidHttpsLogoUrl(themeInput.logoUrl)) {
      setSettingsError('Logo URL must be a valid https:// URL.');
      return;
    }

    setSavingSettings(true);
    try {
      const res = await api.put(`/api/forms/${id}/settings`, {
        version: formVersionRef.current,
        confirmationTitle: settingsData.confirmationTitle,
        confirmationMessage: settingsData.confirmationMessage,
        maxResponses: parsedMax,
        opensAt: opensAtIso,
        closesAt: closesAtIso,
        closedMessage: settingsData.closedMessage,
        notifyOnSubmission: settingsData.notifyOnSubmission,
        theme: {
          accentColor: themeInput.accentColor.trim(),
          backgroundColor: themeInput.backgroundColor.trim(),
          headerText: themeInput.headerText.trim(),
          logoUrl: themeInput.logoUrl.trim()
        }
      });
      if (res?.data?.success && res.data?.data) {
        if (res.data.data.version !== undefined) {
          formVersionRef.current = res.data.data.version;
        }
        toast.success('Form settings saved');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save settings';
      setSettingsError(msg);
      toast.error(msg);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="flex-1">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        {loading ? (
          <Loader size="lg" />
        ) : (
          <>
            {/* Top Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 text-sm opacity-75 hover:opacity-100"
              >
                <FiArrowLeft /> Back to Dashboard
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/form/${id}?preview=true`)}
                  className="btn btn-secondary text-sm py-1.5 px-3"
                >
                  <FiEye /> Preview
                </button>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="btn btn-secondary text-sm py-1.5 px-3"
                >
                  <FiShare2 /> Copy Link
                </button>
                <Link to={`/responses/${id}`} className="btn btn-secondary text-sm py-1.5 px-3">
                  <FiBarChart2 /> Responses
                </Link>
                <button
                  type="button"
                  onClick={() => setShowSettings((prev) => !prev)}
                  aria-expanded={showSettings}
                  className={`btn text-sm py-1.5 px-3 ${showSettings ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <FiSettings /> Settings
                </button>
                <button
                  type="button"
                  onClick={() => setShowWebhooks((prev) => !prev)}
                  aria-expanded={showWebhooks}
                  className={`btn text-sm py-1.5 px-3 ${showWebhooks ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <FiGlobe /> Webhooks
                </button>
              </div>
            </div>

            {/* Form Settings Panel */}
            {showSettings && (
              <form
                onSubmit={handleSaveSettings}
                aria-label="Form Settings"
                className="card p-6 mb-6 space-y-4 border border-gray-200 dark:border-border-default"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">Form Settings</h2>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    className="text-sm opacity-70 hover:opacity-100"
                  >
                    Close
                  </button>
                </div>

                {settingsError && (
                  <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                    {settingsError}
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="settings-confirmation-title"
                      className="text-xs font-medium opacity-75"
                    >
                      Confirmation Title
                    </label>
                    <input
                      id="settings-confirmation-title"
                      type="text"
                      maxLength={200}
                      value={settingsData.confirmationTitle}
                      onChange={(e) =>
                        setSettingsData((prev) => ({ ...prev, confirmationTitle: e.target.value }))
                      }
                      className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="settings-max-responses"
                      className="text-xs font-medium opacity-75"
                    >
                      Maximum Responses (blank = unlimited)
                    </label>
                    <input
                      id="settings-max-responses"
                      type="number"
                      min={1}
                      value={settingsData.maxResponses}
                      onChange={(e) =>
                        setSettingsData((prev) => ({ ...prev, maxResponses: e.target.value }))
                      }
                      placeholder="Unlimited"
                      className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-confirmation-message"
                    className="text-xs font-medium opacity-75"
                  >
                    Confirmation Message
                  </label>
                  <textarea
                    id="settings-confirmation-message"
                    rows={2}
                    maxLength={1000}
                    value={settingsData.confirmationMessage}
                    onChange={(e) =>
                      setSettingsData((prev) => ({ ...prev, confirmationMessage: e.target.value }))
                    }
                    className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="settings-opens-at" className="text-xs font-medium opacity-75">
                      Opens At (optional)
                    </label>
                    <input
                      id="settings-opens-at"
                      type="datetime-local"
                      value={settingsData.opensAt}
                      onChange={(e) =>
                        setSettingsData((prev) => ({ ...prev, opensAt: e.target.value }))
                      }
                      className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="settings-closes-at" className="text-xs font-medium opacity-75">
                      Closes At (optional)
                    </label>
                    <input
                      id="settings-closes-at"
                      type="datetime-local"
                      value={settingsData.closesAt}
                      onChange={(e) =>
                        setSettingsData((prev) => ({ ...prev, closesAt: e.target.value }))
                      }
                      className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-closed-message"
                    className="text-xs font-medium opacity-75"
                  >
                    Closed / Unavailable Message
                  </label>
                  <input
                    id="settings-closed-message"
                    type="text"
                    maxLength={500}
                    value={settingsData.closedMessage}
                    onChange={(e) =>
                      setSettingsData((prev) => ({ ...prev, closedMessage: e.target.value }))
                    }
                    className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                  />
                </div>

                {/* Theme & Branding Section */}
                <div className="border-t border-gray-200 dark:border-border-default pt-4 mt-2 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold">Theme & Branding</h4>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsData((prev) => ({
                          ...prev,
                          theme: { ...DEFAULT_FORM_THEME }
                        }))
                      }
                      className="text-xs underline opacity-75 hover:opacity-100"
                    >
                      Reset Theme
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="theme-accent-color"
                        className="text-xs font-medium opacity-75"
                      >
                        Accent Color (#RRGGBB)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Accent color picker"
                          value={
                            isValidHexColor(settingsData.theme?.accentColor)
                              ? settingsData.theme.accentColor
                              : '#111827'
                          }
                          onChange={(e) =>
                            setSettingsData((prev) => ({
                              ...prev,
                              theme: { ...prev.theme, accentColor: e.target.value }
                            }))
                          }
                          className="h-9 w-10 rounded border border-gray-200 dark:border-border-default cursor-pointer bg-transparent"
                        />
                        <input
                          id="theme-accent-color"
                          type="text"
                          placeholder="#111827"
                          maxLength={7}
                          value={settingsData.theme?.accentColor || ''}
                          onChange={(e) =>
                            setSettingsData((prev) => ({
                              ...prev,
                              theme: { ...prev.theme, accentColor: e.target.value }
                            }))
                          }
                          className="flex-1 px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="theme-background-color"
                        className="text-xs font-medium opacity-75"
                      >
                        Background Color (#RRGGBB)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Background color picker"
                          value={
                            isValidHexColor(settingsData.theme?.backgroundColor)
                              ? settingsData.theme.backgroundColor
                              : '#f9fafb'
                          }
                          onChange={(e) =>
                            setSettingsData((prev) => ({
                              ...prev,
                              theme: { ...prev.theme, backgroundColor: e.target.value }
                            }))
                          }
                          className="h-9 w-10 rounded border border-gray-200 dark:border-border-default cursor-pointer bg-transparent"
                        />
                        <input
                          id="theme-background-color"
                          type="text"
                          placeholder="#f9fafb"
                          maxLength={7}
                          value={settingsData.theme?.backgroundColor || ''}
                          onChange={(e) =>
                            setSettingsData((prev) => ({
                              ...prev,
                              theme: { ...prev.theme, backgroundColor: e.target.value }
                            }))
                          }
                          className="flex-1 px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="theme-header-text" className="text-xs font-medium opacity-75">
                        Header Banner Text (optional)
                      </label>
                      <input
                        id="theme-header-text"
                        type="text"
                        maxLength={200}
                        placeholder="e.g. Acme Corp Survey"
                        value={settingsData.theme?.headerText || ''}
                        onChange={(e) =>
                          setSettingsData((prev) => ({
                            ...prev,
                            theme: { ...prev.theme, headerText: e.target.value }
                          }))
                        }
                        className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="theme-logo-url" className="text-xs font-medium opacity-75">
                        Logo URL (https:// only)
                      </label>
                      <input
                        id="theme-logo-url"
                        type="url"
                        maxLength={2048}
                        placeholder="https://example.com/logo.png"
                        value={settingsData.theme?.logoUrl || ''}
                        onChange={(e) =>
                          setSettingsData((prev) => ({
                            ...prev,
                            theme: { ...prev.theme, logoUrl: e.target.value }
                          }))
                        }
                        className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary"
                      />
                    </div>
                  </div>

                  {/* Live Theme Preview */}
                  {(() => {
                    const { safeTheme, themeStyle } = getPublicFormThemeStyle(settingsData.theme);
                    return (
                      <div
                        data-testid="theme-live-preview"
                        className="p-4 rounded-lg border border-gray-200 dark:border-border-default"
                        style={{
                          ...themeStyle,
                          backgroundColor: themeStyle['--form-bg'] || undefined
                        }}
                      >
                        <div
                          className="card p-4 border-t-4"
                          style={{
                            borderTopColor: themeStyle['--form-accent'] || undefined
                          }}
                        >
                          <div className="flex items-center gap-3">
                            {safeTheme.logoUrl && (
                              <img
                                src={safeTheme.logoUrl}
                                alt="Theme logo preview"
                                className="h-8 w-8 object-contain rounded"
                              />
                            )}
                            <div>
                              {safeTheme.headerText && (
                                <p className="text-xs font-medium opacity-75">
                                  {safeTheme.headerText}
                                </p>
                              )}
                              <p className="text-sm font-semibold">
                                {formData.title || 'Untitled Form'}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsData.notifyOnSubmission}
                      onChange={(e) =>
                        setSettingsData((prev) => ({
                          ...prev,
                          notifyOnSubmission: e.target.checked
                        }))
                      }
                      className="w-4 h-4 rounded"
                    />
                    <span>Email me when a new response is submitted</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="btn btn-primary text-sm py-1.5 px-4"
                  >
                    {savingSettings ? 'Saving...' : 'Save Settings'}
                  </button>
                </div>
              </form>
            )}
            {/* Webhooks Panel */}
            {showWebhooks && <WebhookManager formId={id} />}
            {/* Form Header */}
            <div className="card p-6 mb-6">
              <div className="flex gap-2 items-start w-full mb-4">
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => handleFormTextChange('title', e.target.value)}
                  onBlur={handleFormBlur}
                  className="text-3xl font-bold w-full bg-transparent border-none focus:outline-none theme-transition flex-1"
                  placeholder="Form Title"
                  aria-label="Form title"
                />
                <button
                  onClick={() => handleImproveWording('title', formData.title)}
                  className="text-sm opacity-50 hover:opacity-100 flex items-center shrink-0 mt-2"
                  title="Improve title with AI"
                >
                  <FiZap className="inline mr-1" size={14} /> Improve
                </button>
              </div>
              <div className="flex gap-2 items-start w-full">
                <textarea
                  value={formData.description}
                  onChange={(e) => handleFormTextChange('description', e.target.value)}
                  onBlur={handleFormBlur}
                  rows={2}
                  className="w-full opacity-70 bg-transparent border-none focus:outline-none theme-transition resize-none flex-1"
                  placeholder="Form description (optional)"
                  aria-label="Form description"
                />
                <button
                  onClick={() => handleImproveWording('description', formData.description)}
                  className="text-sm opacity-50 hover:opacity-100 flex items-center shrink-0"
                  title="Improve description with AI"
                >
                  <FiZap className="inline mr-1" size={14} /> Improve
                </button>
              </div>
            </div>

            {/* AI Actions */}
            <div className="flex gap-3 mb-6 items-center flex-wrap">
              <button onClick={() => setShowAIModal(true)} className="btn btn-primary">
                <FiZap /> AI Suggest Questions
              </button>

              <button onClick={handleConsultant} className="btn btn-secondary">
                Form Consultant
              </button>

              <div className="ml-auto flex items-center gap-3">
                {saveStatus === 'saving' && (
                  <span
                    className="text-sm opacity-70 flex items-center gap-1.5"
                    data-testid="save-status-saving"
                  >
                    <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                    Saving...
                  </span>
                )}
                {saveStatus === 'saved' && (
                  <span
                    className="text-sm text-green-600 dark:text-green-400 flex items-center gap-1"
                    data-testid="save-status-saved"
                  >
                    All changes saved
                  </span>
                )}
                {saveStatus === 'error' && (
                  <div className="flex items-center gap-2" data-testid="save-status-error">
                    <span className="text-sm text-red-500 font-medium">Save failed</span>
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="text-xs px-2 py-0.5 bg-red-100 hover:bg-red-200 dark:bg-red-900/40 text-red-700 dark:text-red-300 rounded font-medium transition"
                    >
                      Retry
                    </button>
                  </div>
                )}
                <span className="text-sm opacity-70">Status:</span>
                <CustomSelect
                  value={formData.status}
                  onChange={handleStatusChange}
                  options={[
                    { value: 'draft', label: 'Draft' },
                    { value: 'published', label: 'Published' },
                    { value: 'closed', label: 'Closed' }
                  ]}
                  className="max-w-[120px]"
                />
              </div>
            </div>

            {/* Questions */}
            <DragDropContext onDragEnd={handleDragEnd}>
              <StrictModeDroppable droppableId="questions">
                {(provided) => (
                  <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-4">
                    {questions.map((question, index) => (
                      <Draggable key={question._id} draggableId={question._id} index={index}>
                        {(provided) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            className={`card p-6 theme-transition`}
                          >
                            <div className="flex items-start gap-4">
                              <div
                                {...provided.dragHandleProps}
                                className="mt-2 cursor-move opacity-50 hover:opacity-100"
                              >
                                <FiMove size={20} />
                              </div>

                              <div className="flex-1">
                                <div className="flex gap-2 items-start w-full mb-3 border-b pb-2">
                                  <input
                                    type="text"
                                    value={question.label}
                                    onChange={(e) =>
                                      handleDebouncedQuestionUpdate(question._id, {
                                        label: e.target.value
                                      })
                                    }
                                    onBlur={() => flushQuestionUpdate(question._id)}
                                    className="text-lg font-medium w-full bg-transparent focus:outline-none theme-transition flex-1"
                                    placeholder="Question text"
                                    aria-label={`Question ${index + 1} text`}
                                  />
                                  <button
                                    onClick={() =>
                                      handleImproveWording('question', question.label, question._id)
                                    }
                                    className="text-sm opacity-50 hover:opacity-100 flex items-center shrink-0 mt-1"
                                    title="Improve question wording with AI"
                                  >
                                    <FiZap className="inline mr-1" size={14} /> Improve
                                  </button>
                                </div>

                                <div className="flex gap-3 flex-wrap items-center">
                                  <CustomSelect
                                    value={
                                      question.type === 'checkbox'
                                        ? 'multiple_choice'
                                        : question.type
                                    }
                                    onChange={(val) => {
                                      const updates = { type: val };
                                      if (
                                        !['number', 'short_text', 'long_text', 'email'].includes(
                                          val
                                        )
                                      ) {
                                        updates.validation = {};
                                      } else if (val === 'number' && question.type !== 'number') {
                                        updates.validation = {};
                                      } else if (val !== 'number' && question.type === 'number') {
                                        updates.validation = {};
                                      }
                                      handleImmediateQuestionUpdate(question._id, updates);
                                    }}
                                    options={QUESTION_TYPES}
                                  />

                                  <label className="flex items-center gap-2 text-sm">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(question.required)}
                                      onChange={(e) =>
                                        handleImmediateQuestionUpdate(question._id, {
                                          required: e.target.checked
                                        })
                                      }
                                      className="w-4 h-4"
                                    />
                                    Required
                                  </label>

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteQuestion(question._id)}
                                    aria-label={`Delete question ${index + 1}`}
                                    className="ml-auto text-red-600 hover:opacity-70 transition"
                                  >
                                    <FiTrash2 />
                                  </button>
                                </div>

                                {/* Visibility Rule Section */}
                                <div className="mt-3 text-sm bg-gray-500 bg-opacity-10 p-3 rounded">
                                  <div className="font-semibold mb-2 opacity-70">
                                    Conditional Visibility
                                  </div>
                                  <div className="flex gap-2 flex-wrap">
                                    <CustomSelect
                                      value={question.visibilityRule?.targetQuestionId || ''}
                                      onChange={(val) => {
                                        const newRule = val
                                          ? { targetQuestionId: val, operator: 'equals', value: '' }
                                          : null;
                                        handleImmediateQuestionUpdate(question._id, {
                                          visibilityRule: newRule
                                        });
                                      }}
                                      options={[
                                        { value: '', label: 'Always Visible' },
                                        ...questions
                                          .filter(
                                            (q) =>
                                              q._id !== question._id && q.order < question.order
                                          )
                                          .map((q) => ({ value: q._id, label: q.label }))
                                      ]}
                                    />

                                    {question.visibilityRule && (
                                      <>
                                        <CustomSelect
                                          value={question.visibilityRule.operator || 'equals'}
                                          onChange={(val) =>
                                            handleImmediateQuestionUpdate(question._id, {
                                              visibilityRule: {
                                                ...question.visibilityRule,
                                                operator: val
                                              }
                                            })
                                          }
                                          options={[
                                            { value: 'equals', label: 'Equals' },
                                            { value: 'not_equals', label: 'Does not equal' },
                                            { value: 'contains', label: 'Contains' }
                                          ]}
                                        />
                                        <input
                                          type="text"
                                          placeholder="Value"
                                          value={question.visibilityRule.value || ''}
                                          onChange={(e) =>
                                            handleDebouncedQuestionUpdate(question._id, {
                                              visibilityRule: {
                                                ...question.visibilityRule,
                                                value: e.target.value
                                              }
                                            })
                                          }
                                          onBlur={() => flushQuestionUpdate(question._id)}
                                          className="input px-2 py-1 w-24 h-8 text-sm"
                                        />
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* Options for choice questions */}
                                {[
                                  'single_choice',
                                  'multiple_choice',
                                  'checkbox',
                                  'dropdown'
                                ].includes(question.type) && (
                                  <div className="mt-4 space-y-2">
                                    {(question.options || []).map((option, optIndex) => (
                                      <div key={optIndex} className="flex gap-2">
                                        <input
                                          type="text"
                                          value={option}
                                          onChange={(e) => {
                                            const newOptions = [...question.options];
                                            newOptions[optIndex] = e.target.value;
                                            handleDebouncedQuestionUpdate(question._id, {
                                              options: newOptions
                                            });
                                          }}
                                          onBlur={() => flushQuestionUpdate(question._id)}
                                          className="flex-1 px-3 py-1 rounded text-sm focus:outline-none theme-transition"
                                          placeholder={`Option ${optIndex + 1}`}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const newOptions = question.options.filter(
                                              (_, i) => i !== optIndex
                                            );
                                            handleImmediateQuestionUpdate(question._id, {
                                              options: newOptions
                                            });
                                          }}
                                          aria-label={`Delete option ${optIndex + 1}`}
                                          className="text-red-600 hover:opacity-70"
                                        >
                                          <FiTrash2 size={14} />
                                        </button>
                                      </div>
                                    ))}
                                    <button
                                      onClick={() => {
                                        const newOptions = [...(question.options || []), ''];
                                        handleImmediateQuestionUpdate(question._id, {
                                          options: newOptions
                                        });
                                      }}
                                      className="text-sm opacity-70 hover:opacity-100"
                                    >
                                      + Add option
                                    </button>
                                  </div>
                                )}

                                {['number', 'short_text', 'long_text', 'email'].includes(
                                  question.type
                                ) && (
                                  <div className="mt-4 pt-3 border-t border-gray-200 dark:border-border-subtle">
                                    <p className="text-xs font-medium text-gray-500 dark:text-text-muted mb-2">
                                      Validation Rules
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                      {question.type === 'number' ? (
                                        <>
                                          <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-text-secondary">
                                            <span>Min</span>
                                            <input
                                              type="number"
                                              aria-label="Min value"
                                              value={question.validation?.min ?? ''}
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                const nextValidation = {
                                                  ...(question.validation || {}),
                                                  min: raw === '' ? undefined : Number(raw)
                                                };
                                                handleDebouncedQuestionUpdate(question._id, {
                                                  validation: nextValidation
                                                });
                                              }}
                                              onBlur={() => flushQuestionUpdate(question._id)}
                                              placeholder="No min"
                                              className="px-2.5 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none theme-transition"
                                            />
                                          </label>
                                          <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-text-secondary">
                                            <span>Max</span>
                                            <input
                                              type="number"
                                              aria-label="Max value"
                                              value={question.validation?.max ?? ''}
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                const nextValidation = {
                                                  ...(question.validation || {}),
                                                  max: raw === '' ? undefined : Number(raw)
                                                };
                                                handleDebouncedQuestionUpdate(question._id, {
                                                  validation: nextValidation
                                                });
                                              }}
                                              onBlur={() => flushQuestionUpdate(question._id)}
                                              placeholder="No max"
                                              className="px-2.5 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none theme-transition"
                                            />
                                          </label>
                                        </>
                                      ) : (
                                        <>
                                          <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-text-secondary">
                                            <span>Min Length</span>
                                            <input
                                              type="number"
                                              min={0}
                                              aria-label="Min length"
                                              value={question.validation?.minLength ?? ''}
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                const nextValidation = {
                                                  ...(question.validation || {}),
                                                  minLength: raw === '' ? undefined : Number(raw)
                                                };
                                                handleDebouncedQuestionUpdate(question._id, {
                                                  validation: nextValidation
                                                });
                                              }}
                                              onBlur={() => flushQuestionUpdate(question._id)}
                                              placeholder="No min"
                                              className="px-2.5 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none theme-transition"
                                            />
                                          </label>
                                          <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-text-secondary">
                                            <span>Max Length</span>
                                            <input
                                              type="number"
                                              min={0}
                                              aria-label="Max length"
                                              value={question.validation?.maxLength ?? ''}
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                const nextValidation = {
                                                  ...(question.validation || {}),
                                                  maxLength: raw === '' ? undefined : Number(raw)
                                                };
                                                handleDebouncedQuestionUpdate(question._id, {
                                                  validation: nextValidation
                                                });
                                              }}
                                              onBlur={() => flushQuestionUpdate(question._id)}
                                              placeholder="No max"
                                              className="px-2.5 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none theme-transition"
                                            />
                                          </label>
                                          {['short_text', 'long_text'].includes(question.type) && (
                                            <label className="flex flex-col gap-1 text-xs text-gray-600 dark:text-text-secondary">
                                              <span>Pattern (Regex)</span>
                                              <input
                                                type="text"
                                                aria-label="Pattern regex"
                                                value={question.validation?.pattern ?? ''}
                                                onChange={(e) => {
                                                  const raw = e.target.value;
                                                  const nextValidation = {
                                                    ...(question.validation || {}),
                                                    pattern: raw === '' ? undefined : raw
                                                  };
                                                  handleDebouncedQuestionUpdate(question._id, {
                                                    validation: nextValidation
                                                  });
                                                }}
                                                onBlur={() => flushQuestionUpdate(question._id)}
                                                placeholder="e.g. ^[A-Za-z0-9]+$"
                                                className="px-2.5 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none theme-transition"
                                              />
                                            </label>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </StrictModeDroppable>
            </DragDropContext>

            {/* Add Question Button */}
            <button
              type="button"
              onClick={() => handleAddQuestion()}
              disabled={addingQuestion}
              className="w-full border-2 border-dashed border-gray-300 dark:border-border-default rounded-2xl p-6 hover:bg-gray-50 dark:hover:bg-surface-hover hover:border-gray-400 dark:hover:border-border-strong transition-all duration-200 mt-6 text-gray-600 dark:text-text-secondary font-medium flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <FiPlus className="w-5 h-5" /> Add Question
            </button>

            {/* AI Suggest Modal */}
            {showAIModal && (
              <div
                className="glass-backdrop overflow-y-auto"
                role="dialog"
                aria-modal="true"
                aria-labelledby="ai-modal-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget && !aiLoading) {
                    setShowAIModal(false);
                  }
                }}
              >
                <div ref={aiModalPanelRef} tabIndex={-1} className="glass-panel max-w-2xl my-8">
                  <h2 id="ai-modal-title" className="text-2xl font-bold mb-4">
                    AI Question Generation
                  </h2>
                  <p className="opacity-70 mb-4">
                    Enter a topic and AI will suggest relevant questions for your form.
                  </p>

                  {!proposedQuestions.length ? (
                    <>
                      <input
                        ref={aiTopicInputRef}
                        type="text"
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                        placeholder="e.g., Customer Satisfaction"
                        className="input mb-4"
                        disabled={aiLoading}
                      />

                      <div className="flex gap-3">
                        <button
                          onClick={handleAISuggest}
                          disabled={aiLoading}
                          className="btn flex-1 btn-primary"
                        >
                          <FiZap className="inline mr-2" />
                          {aiLoading ? 'Generating...' : 'Generate Questions'}
                        </button>
                        <button
                          onClick={() => setShowAIModal(false)}
                          disabled={aiLoading}
                          className="btn flex-1 btn-secondary"
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mb-4">
                        <h3 className="font-bold mb-2 text-lg">Proposed Questions</h3>
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
                          {proposedQuestions.map((q, idx) => (
                            <div
                              key={idx}
                              className="p-3 border border-gray-500 border-opacity-30 rounded"
                            >
                              <p className="font-semibold">{q.label}</p>
                              {q.description && (
                                <p className="text-sm opacity-70">{q.description}</p>
                              )}
                              <p className="text-xs opacity-50 mt-1 uppercase">
                                {q.type.replace('_', ' ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex gap-3 mt-4">
                        <button
                          onClick={acceptProposedQuestions}
                          disabled={aiLoading}
                          className="btn flex-1 btn-primary"
                        >
                          {aiLoading ? 'Saving...' : 'Accept All'}
                        </button>
                        <button
                          onClick={rejectProposedQuestions}
                          disabled={aiLoading}
                          className="btn flex-1 btn-secondary"
                        >
                          Reject
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Improve Wording Modal */}
            {showImproveModal && (
              <div
                className="glass-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="improve-modal-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget && !aiLoading) {
                    setShowImproveModal(false);
                    setImproveTarget(null);
                    setImprovements(null);
                  }
                }}
              >
                <div ref={improveModalPanelRef} tabIndex={-1} className="glass-panel">
                  <h2 id="improve-modal-title" className="text-2xl font-bold mb-4">
                    AI Writing Improvement
                  </h2>

                  {aiLoading ? (
                    <div className="py-8">
                      <Loader />
                    </div>
                  ) : improvements ? (
                    <div className="space-y-4">
                      <div className="p-4 border-2 border-primary border-opacity-50 rounded bg-primary bg-opacity-5">
                        <p className="font-medium text-lg mb-2">{improvements.improvedText}</p>
                        {improvements.changesSummary && (
                          <p className="text-sm opacity-70">
                            Changes: {improvements.changesSummary}
                          </p>
                        )}
                      </div>

                      <div className="flex gap-3 mt-6">
                        <button onClick={applyImprovement} className="btn flex-1 btn-primary">
                          Apply
                        </button>
                        <button
                          onClick={() => {
                            setShowImproveModal(false);
                            setImproveTarget(null);
                            setImprovements(null);
                          }}
                          className="btn flex-1 btn-secondary"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* Consultant Modal */}
            {showConsultantModal && (
              <div
                className="glass-backdrop overflow-y-auto"
                role="dialog"
                aria-modal="true"
                aria-labelledby="consultant-modal-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget && !aiLoading) {
                    setShowConsultantModal(false);
                  }
                }}
              >
                <div
                  ref={consultantModalPanelRef}
                  tabIndex={-1}
                  className="glass-panel max-w-2xl my-8"
                >
                  <h2 id="consultant-modal-title" className="text-2xl font-bold mb-4">
                    Form Consultant
                  </h2>

                  {aiLoading ? (
                    <div className="py-8">
                      <Loader />
                    </div>
                  ) : consultantData ? (
                    <div className="space-y-6">
                      <div className="p-4 border rounded bg-gray-500 bg-opacity-10">
                        <h3 className="font-bold mb-2">Overall Assessment</h3>
                        <p>{consultantData.overallAssessment}</p>
                      </div>

                      {consultantData.recommendations?.length > 0 ? (
                        <div className="space-y-4">
                          <h3 className="font-bold text-lg">Recommendations</h3>
                          {consultantData.recommendations.map((rec, i) => (
                            <div key={i} className="p-4 border rounded relative">
                              <span
                                className={`absolute top-2 right-2 text-xs px-2 py-1 rounded capitalize ${
                                  rec.severity === 'warning'
                                    ? 'bg-red-500 text-white'
                                    : rec.severity === 'suggestion'
                                      ? 'bg-yellow-500 text-black'
                                      : 'bg-blue-500 text-white'
                                }`}
                              >
                                {rec.severity}
                              </span>
                              <div className="font-bold mb-1 opacity-70 capitalize">
                                {rec.category} Issue
                              </div>
                              <p className="mb-2">{rec.issue}</p>
                              <div className="text-sm font-semibold text-green-500 mb-1">
                                Suggestion:
                              </div>
                              <p className="text-sm">{rec.suggestion}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p>No major issues found! Looks good.</p>
                      )}
                    </div>
                  ) : null}

                  <button
                    onClick={() => setShowConsultantModal(false)}
                    className="w-full mt-6 btn btn-secondary py-2 rounded hover:opacity-80 transition"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </>
        )}
        <ConfirmDialog
          isOpen={Boolean(pendingDeleteQuestionId)}
          title="Delete Question"
          description="Delete this question?"
          confirmLabel="Delete"
          isLoading={deletingQuestion}
          onConfirm={confirmDeleteQuestion}
          onCancel={() => !deletingQuestion && setPendingDeleteQuestionId(null)}
        />
      </div>
    </div>
  );
};

export default FormBuilder;
