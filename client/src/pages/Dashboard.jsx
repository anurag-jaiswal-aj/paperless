import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { setForms, setLoading, setError, addForm, removeForm } from '../store/formSlice';
import api from '../utils/api';
import {
  FiPlus,
  FiEdit,
  FiTrash2,
  FiBarChart2,
  FiCopy,
  FiShare2,
  FiFileText,
  FiAlertCircle,
  FiSearch,
  FiX
} from 'react-icons/fi';
import Loader from '../components/Loader';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../context/ToastContext';

const Dashboard = () => {
  const dispatch = useDispatch();
  const toast = useToast();
  const { forms, loading, error } = useSelector((state) => state.forms);
  const activeWorkspaceId = useSelector((state) => state.workspace?.activeWorkspaceId || null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingForm, setCreatingForm] = useState(false);
  const creatingFormRef = useRef(false);
  const createModalTriggerRef = useRef(null);
  const titleInputRef = useRef(null);
  const wasCreateModalOpenRef = useRef(false);
  const [deleteFormId, setDeleteFormId] = useState(null);
  const [deletingForm, setDeletingForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [duplicatingId, setDuplicatingId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const requestSeqRef = useRef(0);
  const serverPaginatedRef = useRef(false);

  const filteredForms = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    return forms.filter((form) => {
      const matchesTitle = !trimmed || (form.title || '').toLowerCase().includes(trimmed);
      const normalizedStatus = form.status || 'draft';
      const matchesStatus = statusFilter === 'all' || normalizedStatus === statusFilter;
      return matchesTitle && matchesStatus;
    });
  }, [forms, searchQuery, statusFilter]);

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== 'all';
  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    if (serverPaginatedRef.current) {
      fetchForms(1, '', 'all');
    }
  };
  const [newFormData, setNewFormData] = useState({
    title: '',
    description: ''
  });

  const fetchForms = useCallback(
    async (pageNum = 1, search = '', status = 'all') => {
      const seq = ++requestSeqRef.current;
      dispatch(setLoading(true));
      try {
        const params = new URLSearchParams();
        if (activeWorkspaceId) params.set('workspaceId', activeWorkspaceId);
        if (pageNum > 1) params.set('page', String(pageNum));
        if (search.trim()) params.set('search', search.trim());
        if (status && status !== 'all') params.set('status', status);
        const qs = params.toString();
        const response = await api.get(qs ? `/api/forms?${qs}` : '/api/forms');
        if (seq !== requestSeqRef.current) return;
        if (response.data.success) {
          dispatch(setForms(response.data.data));
          const pagination = response.data.pagination;
          if (pagination) {
            setPage(pagination.page || pageNum);
            setTotalPages(pagination.pages || 1);
            if ((pagination.pages || 1) > 1) {
              serverPaginatedRef.current = true;
            }
          }
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        dispatch(setError(err.response?.data?.message || 'Failed to load forms'));
      }
    },
    [dispatch, activeWorkspaceId]
  );

  const handleSearchChange = (nextSearch) => {
    setSearchQuery(nextSearch);
    if (serverPaginatedRef.current) {
      fetchForms(1, nextSearch, statusFilter);
    }
  };

  const handleStatusChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    if (serverPaginatedRef.current) {
      fetchForms(1, searchQuery, nextStatus);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchForms(1);
  }, [fetchForms]);

  useEffect(() => {
    if (showCreateModal) {
      wasCreateModalOpenRef.current = true;
      titleInputRef.current?.focus();
      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && !creatingFormRef.current) {
          setShowCreateModal(false);
          setNewFormData({ title: '', description: '' });
        }
      };
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    } else if (wasCreateModalOpenRef.current) {
      wasCreateModalOpenRef.current = false;
      createModalTriggerRef.current?.focus();
    }
  }, [showCreateModal]);

  const handleCreateForm = async (e) => {
    e.preventDefault();
    if (creatingFormRef.current) return;
    creatingFormRef.current = true;
    setCreatingForm(true);
    try {
      const response = await api.post('/api/forms', newFormData);
      if (response.data.success) {
        dispatch(addForm(response.data.data));
        toast.success('Form created');
        setShowCreateModal(false);
        setNewFormData({ title: '', description: '' });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create form');
    } finally {
      creatingFormRef.current = false;
      setCreatingForm(false);
    }
  };

  const handleDeleteForm = (formId) => {
    setDeleteFormId(formId);
  };

  const confirmDeleteForm = async () => {
    if (!deleteFormId || deletingForm) return;
    setDeletingForm(true);
    try {
      const response = await api.delete(`/api/forms/${deleteFormId}`);
      if (response.data.success) {
        dispatch(removeForm(deleteFormId));
        toast.success('Form deleted');
        setDeleteFormId(null);
        if (serverPaginatedRef.current) {
          const nextPage = forms.length <= 1 && page > 1 ? page - 1 : page;
          await fetchForms(nextPage, searchQuery, statusFilter);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete form');
    } finally {
      setDeletingForm(false);
    }
  };

  const handleDuplicate = async (formId) => {
    if (duplicatingId === formId) return;
    setDuplicatingId(formId);
    try {
      await api.post(`/api/forms/${formId}/duplicate`);
      toast.success('Form duplicated as draft');
      await fetchForms(page, searchQuery, statusFilter);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to duplicate form');
    } finally {
      setDuplicatingId(null);
    }
  };

  const copyShareLink = async (form) => {
    const formId = typeof form === 'string' ? form : form?._id;
    const status = typeof form === 'string' ? 'published' : form?.status;
    if (status !== 'published') {
      toast.error(
        status === 'draft'
          ? 'Form is currently a draft. Publish it before sharing.'
          : 'Form is closed and not accepting responses.'
      );
      return;
    }
    const link = `${window.location.origin}/form/${formId}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Share link copied to clipboard!');
    } catch {
      toast.error('Failed to copy link');
    }
  };

  return (
    <div className="flex-1">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold mb-2">My Forms</h1>
            <p className="opacity-70">Create and manage your forms</p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              createModalTriggerRef.current = e.currentTarget;
              setShowCreateModal(true);
            }}
            className="btn btn-primary"
          >
            <FiPlus /> Create New Form
          </button>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 border border-red-200 dark:border-red-800 flex items-center gap-3">
            <FiAlertCircle className="w-5 h-5 flex-shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {/* Search & Status Filter */}
        {!loading && (forms.length > 0 || hasActiveFilters) && (
          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <div className="relative flex-1">
              <label htmlFor="dashboard-search" className="sr-only">
                Search forms by title
              </label>
              <FiSearch
                className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none"
                size={16}
                aria-hidden="true"
              />
              <input
                id="dashboard-search"
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search forms by title..."
                aria-label="Search forms by title"
                className="input pl-9 pr-9 w-full"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
                >
                  <FiX size={16} />
                </button>
              )}
            </div>
            <div className="sm:w-48">
              <label htmlFor="dashboard-status-filter" className="sr-only">
                Filter forms by status
              </label>
              <select
                id="dashboard-status-filter"
                value={statusFilter}
                onChange={(e) => handleStatusChange(e.target.value)}
                aria-label="Filter forms by status"
                className="input w-full"
              >
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="closed">Closed</option>
              </select>
            </div>
          </div>
        )}

        {/* Forms Grid */}
        {loading ? (
          <Loader size="lg" />
        ) : forms.length === 0 ? (
          <div className="text-center py-20 px-4 card flex flex-col items-center justify-center bg-transparent border-dashed">
            <div className="bg-surface-elevated p-4 rounded-full mb-4">
              <FiFileText className="w-8 h-8 opacity-50" />
            </div>
            <h3 className="text-xl font-bold mb-2">No forms yet</h3>
            <p className="opacity-70 mb-6 max-w-sm mx-auto">
              Create your first form to start collecting responses and gathering insights.
            </p>
            <button
              type="button"
              onClick={(e) => {
                createModalTriggerRef.current = e.currentTarget;
                setShowCreateModal(true);
              }}
              className="btn btn-primary"
            >
              <FiPlus /> Create New Form
            </button>
          </div>
        ) : filteredForms.length === 0 ? (
          <div className="text-center py-16 px-4 card flex flex-col items-center justify-center bg-transparent border-dashed">
            <h3 className="text-xl font-bold mb-2">No forms match your filters</h3>
            <p className="opacity-70 mb-6 max-w-sm mx-auto">
              Try adjusting your search query or status filter.
            </p>
            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="btn btn-secondary">
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredForms.map((form) => (
              <div key={form._id} className="card flex flex-col">
                <div className="card-header border-b border-border-default">
                  <div className="flex justify-between items-start mb-1">
                    <h3 className="text-xl font-bold line-clamp-1" title={form.title}>
                      {form.title}
                    </h3>
                    <span
                      className={`text-xs px-2 py-1 rounded-full font-medium ${
                        form.status === 'published'
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                          : form.status === 'closed'
                            ? 'bg-surface-hover text-text-secondary'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                      }`}
                    >
                      {form.status
                        ? form.status.charAt(0).toUpperCase() + form.status.slice(1)
                        : 'Draft'}
                    </span>
                  </div>
                  <p className="opacity-70 text-sm line-clamp-2 min-h-[2.5rem]">
                    {form.description || 'No description'}
                  </p>
                </div>

                <div className="card-content mt-4 flex-1 flex flex-col justify-between">
                  <div className="text-sm font-medium mb-4 flex items-center gap-2">
                    <div className="bg-primary/10 text-primary px-2 py-1 rounded">
                      {form.responseCount || 0} responses
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-auto pt-4 border-t border-border-default">
                    <Link to={`/builder/${form._id}`} className="btn btn-secondary text-sm w-full">
                      <FiEdit size={14} /> Edit
                    </Link>

                    <Link
                      to={`/responses/${form._id}`}
                      className="btn btn-secondary text-sm w-full"
                    >
                      <FiBarChart2 size={14} /> Results
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDuplicate(form._id)}
                      disabled={duplicatingId === form._id}
                      aria-label={`Duplicate ${form.title}`}
                      className="btn btn-secondary text-sm w-full disabled:opacity-50"
                    >
                      <FiCopy size={14} />{' '}
                      {duplicatingId === form._id ? 'Duplicating...' : 'Duplicate'}
                    </button>

                    <button
                      type="button"
                      onClick={() => copyShareLink(form)}
                      aria-label={`Share ${form.title}`}
                      className="btn btn-secondary text-sm w-full"
                    >
                      <FiShare2 size={14} /> Share
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteForm(form._id)}
                      aria-label={`Delete ${form.title}`}
                      className="btn btn-secondary text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 w-full"
                    >
                      <FiTrash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex justify-between items-center mt-8 p-4 bg-white dark:bg-surface-card rounded-xl border shadow-sm">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => fetchForms(page - 1, searchQuery, statusFilter)}
              className="btn btn-secondary"
            >
              Previous
            </button>
            <span className="opacity-70 font-medium">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => fetchForms(page + 1, searchQuery, statusFilter)}
              className="btn btn-secondary"
            >
              Next
            </button>
          </div>
        )}

        {/* Create Form Modal */}
        {showCreateModal && (
          <div
            className="glass-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-form-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !creatingForm) {
                setShowCreateModal(false);
                setNewFormData({ title: '', description: '' });
              }
            }}
          >
            <div className="glass-panel">
              <h2 id="create-form-modal-title" className="text-2xl font-bold mb-6">
                Create New Form
              </h2>

              <form onSubmit={handleCreateForm} className="space-y-4">
                <div>
                  <label htmlFor="title" className="block mb-2 font-medium">
                    Form Title *
                  </label>
                  <input
                    ref={titleInputRef}
                    type="text"
                    id="title"
                    value={newFormData.title}
                    onChange={(e) => setNewFormData({ ...newFormData, title: e.target.value })}
                    required
                    className="input"
                    placeholder="e.g., Customer Feedback Survey"
                  />
                </div>

                <div>
                  <label htmlFor="description" className="block mb-2 font-medium">
                    Description (optional)
                  </label>
                  <textarea
                    id="description"
                    value={newFormData.description}
                    onChange={(e) =>
                      setNewFormData({ ...newFormData, description: e.target.value })
                    }
                    rows={3}
                    className="input"
                    placeholder="Brief description of your form"
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button type="submit" disabled={creatingForm} className="btn flex-1 btn-primary">
                    {creatingForm ? 'Creating...' : 'Create Form'}
                  </button>
                  <button
                    type="button"
                    disabled={creatingForm}
                    onClick={() => {
                      setShowCreateModal(false);
                      setNewFormData({ title: '', description: '' });
                    }}
                    className="btn flex-1 btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        <ConfirmDialog
          isOpen={Boolean(deleteFormId)}
          title="Delete Form"
          description="Are you sure you want to delete this form? This action cannot be undone."
          confirmLabel="Delete"
          isLoading={deletingForm}
          onConfirm={confirmDeleteForm}
          onCancel={() => !deletingForm && setDeleteFormId(null)}
        />
      </div>
    </div>
  );
};

export default Dashboard;
