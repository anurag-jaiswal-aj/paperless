import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import api from '../utils/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  FiDownload,
  FiZap,
  FiArrowLeft,
  FiBarChart2,
  FiAlertCircle,
  FiTrash2,
  FiEye,
  FiGrid,
  FiList
} from 'react-icons/fi';
import Loader from '../components/Loader';
import ConfirmDialog from '../components/ConfirmDialog';
import FilePreviewModal, { isPreviewableMimeType } from '../components/FilePreviewModal';
import { useToast } from '../context/ToastContext';

const getQuestionId = (questionRef) => {
  if (!questionRef) return null;
  if (typeof questionRef === 'string') return questionRef;
  if (typeof questionRef === 'object') {
    if (questionRef._id) return String(questionRef._id);
    if (questionRef.id) return String(questionRef.id);
  }
  return null;
};

const formatFileSize = (bytes) => {
  if (typeof bytes !== 'number' || isNaN(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const getCategoryItems = (ids, indexes) => {
  if (Array.isArray(ids) && ids.length > 0) {
    return { items: ids, isId: true };
  }
  if (Array.isArray(indexes) && indexes.length > 0) {
    return { items: indexes, isId: false };
  }
  return { items: [], isId: false };
};

const renderAnswerContent = (answer, response, formId, onPreviewFile) => {
  if (answer == null || answer.value == null) {
    return null;
  }

  const { value } = answer;

  if (Array.isArray(value)) {
    return <span>{value.join(', ')}</span>;
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return <span>{String(value)}</span>;
  }

  if (typeof value === 'object') {
    const isFileAnswer =
      Boolean(value.originalName) ||
      Boolean(value.key) ||
      Boolean(value.mimeType) ||
      Boolean(value.fileName) ||
      Boolean(value.filename) ||
      answer.questionId?.type === 'file' ||
      answer.questionId?.type === 'file_upload';

    if (isFileAnswer) {
      const fileName =
        value.originalName ||
        value.fileName ||
        value.filename ||
        (typeof value.key === 'string' ? value.key.split('/').pop() : null) ||
        'Download file';

      const questionId = getQuestionId(answer.questionId);
      const respId = response?._id;
      const fileSizeText = formatFileSize(value.size);

      if (formId && respId && questionId) {
        const downloadUrl = `/api/responses/${encodeURIComponent(formId)}/${encodeURIComponent(respId)}/file/${encodeURIComponent(questionId)}`;
        const inlineUrl = `${downloadUrl}?inline=1`;
        const canPreview = Boolean(onPreviewFile) && isPreviewableMimeType(value.mimeType);
        return (
          <div className="inline-flex flex-wrap items-center gap-3">
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium break-all"
              aria-label={`Download ${fileName}`}
            >
              <FiDownload className="shrink-0" size={16} />
              <span>{fileName}</span>
              {fileSizeText && (
                <span className="text-xs opacity-60 font-normal">({fileSizeText})</span>
              )}
            </a>
            {canPreview && (
              <button
                type="button"
                onClick={() =>
                  onPreviewFile({
                    fileName,
                    mimeType: value.mimeType,
                    downloadUrl,
                    inlineUrl
                  })
                }
                className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
                aria-label={`Preview ${fileName}`}
              >
                <FiEye size={13} />
                <span>Preview</span>
              </button>
            )}
          </div>
        );
      }

      return (
        <span className="inline-flex items-center gap-1.5 text-sm opacity-80 break-all">
          <FiDownload className="shrink-0" size={16} />
          <span>{fileName}</span>
          {fileSizeText && <span className="text-xs opacity-60 font-normal">({fileSizeText})</span>}
        </span>
      );
    }

    try {
      const json = JSON.stringify(value);
      return <span>{json === '{}' ? '' : json}</span>;
    } catch (e) {
      return <span>[Object]</span>;
    }
  }

  return <span>{String(value)}</span>;
};

const Responses = () => {
  const { id } = useParams();
  const { theme } = useSelector((state) => state.theme);
  const [form, setForm] = useState(null);
  const [responses, setResponses] = useState([]);
  const [deletingResponseId, setDeletingResponseId] = useState(null);
  const [pendingDeleteResponseId, setPendingDeleteResponseId] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const toast = useToast();
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState('');
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [themes, setThemes] = useState(null);
  const [generatingThemes, setGeneratingThemes] = useState(false);
  const [categories, setCategories] = useState(null);
  const [generatingCategories, setGeneratingCategories] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResponses, setTotalResponses] = useState(0);
  const [fetchError, setFetchError] = useState(null);
  const [startDateInput, setStartDateInput] = useState('');
  const [endDateInput, setEndDateInput] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedRange, setAppliedRange] = useState({ startDate: '', endDate: '' });
  const [appliedSearch, setAppliedSearch] = useState('');
  const [dateError, setDateError] = useState('');
  const [viewMode, setViewMode] = useState('card');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const exportCleanupRef = useRef([]);
  const requestSeqRef = useRef(0);
  const analyticsSeqRef = useRef(0);
  const summarySeqRef = useRef(0);
  const themesSeqRef = useRef(0);
  const categoriesSeqRef = useRef(0);

  const buildDateQuery = (range) => {
    const params = new URLSearchParams();
    if (range?.startDate) params.set('startDate', range.startDate);
    if (range?.endDate) params.set('endDate', range.endDate);
    return params.toString();
  };

  const buildFilterQuery = (range, search) => {
    const params = new URLSearchParams();
    if (range?.startDate) params.set('startDate', range.startDate);
    if (range?.endDate) params.set('endDate', range.endDate);
    if (search) params.set('search', search);
    return params.toString();
  };

  const fetchResponses = async (pageNum, range = appliedRange, search = appliedSearch) => {
    const seq = ++requestSeqRef.current;
    setSelectedIds([]);
    try {
      const filterQs = buildFilterQuery(range, search);
      const res = await api.get(
        `/api/responses/${id}?page=${pageNum}&limit=${pageSize || 10}${filterQs ? `&${filterQs}` : ''}`
      );
      if (seq !== requestSeqRef.current) return;
      setResponses(res.data.data);
      setTotalPages(res.data.pagination.pages);
      setPage(res.data.pagination.page);
      if (res.data.pagination?.limit) {
        setPageSize(res.data.pagination.limit);
      }
      if (res.data.pagination?.total !== undefined) {
        setTotalResponses(res.data.pagination.total);
      }
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      console.error('Failed to load page', err);
      toast.error(err.response?.data?.message || 'Failed to load responses');
    }
  };

  const refreshAnalytics = async (
    targetFormId = id,
    range = appliedRange,
    search = appliedSearch
  ) => {
    const seq = ++analyticsSeqRef.current;
    try {
      const filterQs = buildFilterQuery(range, search);
      const analyticsRes = await api.get(
        `/api/responses/${targetFormId}/analytics${filterQs ? `?${filterQs}` : ''}`
      );
      if (seq !== analyticsSeqRef.current) return;
      setAnalytics(analyticsRes.data.data);
      if (analyticsRes.data.data?.totalResponses !== undefined) {
        setTotalResponses(analyticsRes.data.data.totalResponses);
      }
    } catch (err) {
      if (seq !== analyticsSeqRef.current) return;
      console.error('Failed to refresh analytics', err);
      toast.error(err.response?.data?.message || 'Failed to refresh analytics');
    }
  };

  const refreshAfterDeletion = async (deletedCountOnPage = 1) => {
    summarySeqRef.current++;
    themesSeqRef.current++;
    categoriesSeqRef.current++;
    setSummary('');
    setThemes(null);
    setCategories(null);
    setSelectedIds([]);
    const nextPage = responses.length <= deletedCountOnPage && page > 1 ? page - 1 : page;
    await Promise.all([
      fetchResponses(nextPage, appliedRange, appliedSearch),
      refreshAnalytics(id, appliedRange, appliedSearch)
    ]);
  };

  const fetchData = useCallback(
    async (range = { startDate: '', endDate: '' }, search = '') => {
      const seq = ++requestSeqRef.current;
      setSelectedIds([]);
      setLoading(true);
      setFetchError(null);
      try {
        const filterQs = buildFilterQuery(range, search);
        const [formRes, responsesRes, analyticsRes] = await Promise.all([
          api.get(`/api/forms/${id}`),
          api.get(`/api/responses/${id}?page=1&limit=10${filterQs ? `&${filterQs}` : ''}`),
          api.get(`/api/responses/${id}/analytics${filterQs ? `?${filterQs}` : ''}`)
        ]);
        if (seq !== requestSeqRef.current) return;

        setForm(formRes.data.data.form);
        setResponses(responsesRes.data.data);
        setTotalPages(responsesRes.data.pagination.pages);
        setPage(responsesRes.data.pagination.page || 1);
        if (responsesRes.data.pagination?.limit) {
          setPageSize(responsesRes.data.pagination.limit);
        }
        if (responsesRes.data.pagination?.total !== undefined) {
          setTotalResponses(responsesRes.data.pagination.total);
        } else if (analyticsRes.data.data?.totalResponses !== undefined) {
          setTotalResponses(analyticsRes.data.data.totalResponses);
        }
        setAnalytics(analyticsRes.data.data);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setFetchError(err.response?.data?.message || 'Failed to load responses');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    // eslint-disable-next-line
    fetchData({ startDate: '', endDate: '' });
  }, [fetchData]);

  const handleApplyDateFilter = (e) => {
    e.preventDefault();
    if (startDateInput && endDateInput && endDateInput < startDateInput) {
      setDateError('End date cannot be before start date.');
      return;
    }
    setDateError('');
    const nextRange = { startDate: startDateInput, endDate: endDateInput };
    const nextSearch = searchInput.trim();
    setAppliedRange(nextRange);
    setAppliedSearch(nextSearch);
    summarySeqRef.current++;
    themesSeqRef.current++;
    categoriesSeqRef.current++;
    setGeneratingSummary(false);
    setGeneratingThemes(false);
    setGeneratingCategories(false);
    setSummary('');
    setThemes(null);
    setCategories(null);
    fetchData(nextRange, nextSearch);
  };

  const handleClearDateFilter = () => {
    setStartDateInput('');
    setEndDateInput('');
    setSearchInput('');
    setDateError('');
    const emptyRange = { startDate: '', endDate: '' };
    setAppliedRange(emptyRange);
    setAppliedSearch('');
    summarySeqRef.current++;
    themesSeqRef.current++;
    categoriesSeqRef.current++;
    setGeneratingSummary(false);
    setGeneratingThemes(false);
    setGeneratingCategories(false);
    setSummary('');
    setThemes(null);
    setCategories(null);
    fetchData(emptyRange, '');
  };

  useEffect(() => {
    return () => {
      exportCleanupRef.current.forEach(({ url, timerId }) => {
        clearTimeout(timerId);
        window.URL.revokeObjectURL(url);
      });
      exportCleanupRef.current = [];
    };
  }, []);

  const handleExport = async (format) => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    let objectUrl = null;
    try {
      const filterQs = buildFilterQuery(appliedRange, appliedSearch);
      const response = await api.get(
        `/api/responses/${id}/export?format=${format}${filterQs ? `&${filterQs}` : ''}`,
        {
          responseType: format === 'csv' ? 'blob' : 'json'
        }
      );

      if (format === 'csv') {
        objectUrl = window.URL.createObjectURL(new Blob([response.data]));
        const link = document.createElement('a');
        link.href = objectUrl;
        link.setAttribute('download', `responses-${id}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        const dataStr = JSON.stringify(response.data.data, null, 2);
        const dataBlob = new Blob([dataStr], { type: 'application/json' });
        objectUrl = window.URL.createObjectURL(dataBlob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.setAttribute('download', `responses-${id}.json`);
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      const urlToRevoke = objectUrl;
      objectUrl = null;
      const timerId = setTimeout(() => {
        window.URL.revokeObjectURL(urlToRevoke);
        exportCleanupRef.current = exportCleanupRef.current.filter(
          (entry) => entry.timerId !== timerId
        );
      }, 1000);
      exportCleanupRef.current.push({ url: urlToRevoke, timerId });
    } catch (err) {
      if (objectUrl) {
        window.URL.revokeObjectURL(objectUrl);
      }
      toast.error('Failed to export responses');
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const handleGenerateSummary = async () => {
    const seq = ++summarySeqRef.current;
    setGeneratingSummary(true);
    try {
      const dateQs = buildDateQuery(appliedRange);
      const response = await api.post(
        `/api/ai/responses/summary/${id}${dateQs ? `?${dateQs}` : ''}`
      );
      if (seq !== summarySeqRef.current) return;
      if (response.data.success) {
        setSummary(response.data.data);
      }
    } catch (err) {
      if (seq !== summarySeqRef.current) return;
      toast.error(err.response?.data?.message || 'Failed to generate summary. Check your API key.');
    } finally {
      if (seq === summarySeqRef.current) {
        setGeneratingSummary(false);
      }
    }
  };

  const handleExtractThemes = async () => {
    const seq = ++themesSeqRef.current;
    setGeneratingThemes(true);
    try {
      const dateQs = buildDateQuery(appliedRange);
      const response = await api.post(
        `/api/ai/responses/themes/${id}${dateQs ? `?${dateQs}` : ''}`
      );
      if (seq !== themesSeqRef.current) return;
      if (response.data.success) {
        setThemes(response.data.data.themes);
      }
    } catch (err) {
      if (seq !== themesSeqRef.current) return;
      toast.error(err.response?.data?.message || 'Failed to extract themes.');
    } finally {
      if (seq === themesSeqRef.current) {
        setGeneratingThemes(false);
      }
    }
  };

  const handleCategorize = async () => {
    const seq = ++categoriesSeqRef.current;
    setGeneratingCategories(true);
    try {
      const dateQs = buildDateQuery(appliedRange);
      const response = await api.post(
        `/api/ai/responses/categorize/${id}${dateQs ? `?${dateQs}` : ''}`
      );
      if (seq !== categoriesSeqRef.current) return;
      if (response.data.success) {
        setCategories(response.data.data);
      }
    } catch (err) {
      if (seq !== categoriesSeqRef.current) return;
      toast.error(err.response?.data?.message || 'Failed to categorize responses.');
    } finally {
      if (seq === categoriesSeqRef.current) {
        setGeneratingCategories(false);
      }
    }
  };

  const getResponseNumber = (response, index) => {
    const effectiveTotal = totalResponses || analytics?.totalResponses || responses.length;
    if (effectiveTotal > 0) {
      const currentPage = page || 1;
      const limit = pageSize || 10;
      const globalOffset = (currentPage - 1) * limit;
      const num = effectiveTotal - (globalOffset + index);
      if (num > 0) return num;
    }
    return responses.length - index;
  };

  const getResponseDisplayLabel = (ref, isId = false) => {
    if (categories?.responseMap) {
      const entry = categories.responseMap[ref];
      if (entry) {
        return entry.displayId || `#${entry.number}`;
      }
    }

    if (isId || (typeof ref === 'string' && ref.length > 10)) {
      const idxOnPage = responses.findIndex((r) => (r._id || r.id) === ref);
      if (idxOnPage !== -1) {
        return `#${getResponseNumber(responses[idxOnPage], idxOnPage)}`;
      }
      return '#Unknown';
    }

    const numIdx = Number(ref);
    if (!isNaN(numIdx)) {
      if (page === 1 && responses[numIdx]) {
        return `#${getResponseNumber(responses[numIdx], numIdx)}`;
      }
      if (responses[numIdx]) {
        return `#${getResponseNumber(responses[numIdx], numIdx)}`;
      }
    }

    return '#Unknown';
  };

  const renderChart = (analyticsItem) => {
    if (analyticsItem.data?.type === 'options') {
      // Bar chart for choice questions
      let chartData = [];
      if (Array.isArray(analyticsItem.data?.distribution)) {
        chartData = analyticsItem.data.distribution.map((item) => ({
          name: item.option,
          value: item.count
        }));
      } else if (analyticsItem.data?.counts && typeof analyticsItem.data.counts === 'object') {
        chartData = Object.entries(analyticsItem.data.counts).map(([name, value]) => ({
          name,
          value
        }));
      }

      if (chartData.length === 0) {
        return <div className="text-sm opacity-70">No options data available</div>;
      }

      return (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke={theme === 'light' ? '#ccc' : '#444'} />
            <XAxis dataKey="name" stroke={theme === 'light' ? '#000' : '#fff'} />
            <YAxis stroke={theme === 'light' ? '#000' : '#fff'} />
            <Tooltip
              contentStyle={{
                backgroundColor: theme === 'light' ? '#fff' : '#000',
                border: `1px solid ${theme === 'light' ? '#000' : '#fff'}`
              }}
            />
            <Bar dataKey="value" fill={theme === 'light' ? '#000' : '#fff'} />
          </BarChart>
        </ResponsiveContainer>
      );
    } else if (analyticsItem.data?.type === 'number') {
      const { min, max, average } = analyticsItem.data || {};
      if (average === null || average === undefined) {
        return <div className="text-sm opacity-70">No numeric responses recorded</div>;
      }

      return (
        <div className="grid grid-cols-3 gap-4">
          <div className="p-4 bg-gray-50 dark:bg-surface-hover rounded-xl border border-gray-100 dark:border-border-default text-center">
            <span className="text-xs uppercase tracking-wider opacity-70 block mb-1">Average</span>
            <span className="text-2xl font-bold">{average}</span>
          </div>
          <div className="p-4 bg-gray-50 dark:bg-surface-hover rounded-xl border border-gray-100 dark:border-border-default text-center">
            <span className="text-xs uppercase tracking-wider opacity-70 block mb-1">Min</span>
            <span className="text-2xl font-bold">{min ?? 'N/A'}</span>
          </div>
          <div className="p-4 bg-gray-50 dark:bg-surface-hover rounded-xl border border-gray-100 dark:border-border-default text-center">
            <span className="text-xs uppercase tracking-wider opacity-70 block mb-1">Max</span>
            <span className="text-2xl font-bold">{max ?? 'N/A'}</span>
          </div>
        </div>
      );
    } else if (analyticsItem.data?.type === 'rating') {
      // Bar chart for ratings
      const distribution =
        analyticsItem.data?.distribution && typeof analyticsItem.data.distribution === 'object'
          ? analyticsItem.data.distribution
          : {};
      const chartData = Object.entries(distribution).map(([rating, count]) => ({
        name: `${rating} ★`,
        value: count
      }));

      return (
        <div>
          <div className="mb-4 text-lg font-medium">
            Average: {analyticsItem.data?.average ?? 0} / 5
          </div>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={theme === 'light' ? '#ccc' : '#444'} />
              <XAxis dataKey="name" stroke={theme === 'light' ? '#000' : '#fff'} />
              <YAxis stroke={theme === 'light' ? '#000' : '#fff'} />
              <Tooltip
                contentStyle={{
                  backgroundColor: theme === 'light' ? '#fff' : '#000',
                  border: `1px solid ${theme === 'light' ? '#000' : '#fff'}`
                }}
              />
              <Bar dataKey="value" fill={theme === 'light' ? '#000' : '#fff'} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    } else {
      return <div className="text-sm opacity-70">{analyticsItem.totalAnswers} text responses</div>;
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }

  return (
    <div className="flex-1">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-8">
          <div>
            <Link
              to="/dashboard"
              className="text-sm opacity-70 hover:opacity-100 flex items-center gap-1 mb-2"
            >
              <FiArrowLeft /> Back to Dashboard
            </Link>
            <h1 className="text-3xl font-bold mb-2">{form?.title}</h1>
            <p className="opacity-70">{analytics?.totalResponses || 0} responses</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => handleExport('json')}
              disabled={exporting}
              className="btn btn-secondary"
            >
              <FiDownload /> {exporting ? 'Exporting...' : 'Export JSON'}
            </button>
            <button
              onClick={() => handleExport('csv')}
              disabled={exporting}
              className="btn btn-secondary"
            >
              <FiDownload /> {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        </div>

        {/* Date Range Filter */}
        <form
          onSubmit={handleApplyDateFilter}
          aria-label="Filter responses by date range"
          className="card p-4 mb-6 flex flex-wrap items-end gap-4"
        >
          <div className="flex flex-col gap-1 flex-1 min-w-[200px]">
            <label htmlFor="responses-search" className="text-xs font-medium opacity-75">
              Keyword search
            </label>
            <input
              id="responses-search"
              type="text"
              value={searchInput}
              maxLength={200}
              placeholder="Search responses..."
              onChange={(e) => setSearchInput(e.target.value)}
              className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary theme-transition"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="responses-start-date" className="text-xs font-medium opacity-75">
              Start date (UTC)
            </label>
            <input
              id="responses-start-date"
              type="date"
              value={startDateInput}
              onChange={(e) => {
                setStartDateInput(e.target.value);
                if (dateError) setDateError('');
              }}
              className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary theme-transition"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="responses-end-date" className="text-xs font-medium opacity-75">
              End date (UTC)
            </label>
            <input
              id="responses-end-date"
              type="date"
              value={endDateInput}
              onChange={(e) => {
                setEndDateInput(e.target.value);
                if (dateError) setDateError('');
              }}
              className="px-3 py-1.5 rounded text-sm border border-gray-200 dark:border-border-default bg-white dark:bg-surface-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary theme-transition"
            />
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" className="btn btn-primary text-sm py-1.5 px-4">
              Apply
            </button>
            {(appliedRange.startDate ||
              appliedRange.endDate ||
              appliedSearch ||
              startDateInput ||
              endDateInput ||
              searchInput) && (
              <button
                type="button"
                onClick={handleClearDateFilter}
                className="btn btn-secondary text-sm py-1.5 px-4"
              >
                Clear
              </button>
            )}
          </div>
          {(appliedRange.startDate || appliedRange.endDate) && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-medium">
              Filtered (UTC): {appliedRange.startDate || 'Any'} to {appliedRange.endDate || 'Any'}
            </span>
          )}
          {appliedSearch && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-medium">
              Search: &ldquo;{appliedSearch}&rdquo;
            </span>
          )}
          {dateError && (
            <p role="alert" className="w-full text-xs text-red-600 dark:text-red-400">
              {dateError}
            </p>
          )}
        </form>

        {fetchError ? (
          <div className="card p-12 text-center border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/10">
            <div className="w-16 h-16 rounded-2xl bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-4">
              <FiAlertCircle className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold mb-2 text-red-800 dark:text-red-300">
              Failed to load responses
            </h3>
            <p className="opacity-80 max-w-sm mx-auto mb-6 text-sm text-red-700 dark:text-red-400">
              {fetchError}
            </p>
            <button
              onClick={() => {
                setLoading(true);
                fetchData(appliedRange, appliedSearch);
              }}
              className="btn btn-primary"
            >
              Retry
            </button>
          </div>
        ) : responses.length === 0 ? (
          <div className="text-center py-20 px-4 card flex flex-col items-center justify-center bg-transparent border-dashed">
            <div className="bg-gray-100 dark:bg-surface-elevated p-4 rounded-full mb-4">
              <FiBarChart2 className="w-8 h-8 opacity-50" />
            </div>
            <h3 className="text-xl font-bold mb-2">
              {appliedRange.startDate || appliedRange.endDate || appliedSearch
                ? 'No matching responses'
                : 'No responses yet'}
            </h3>
            <p className="opacity-70 max-w-sm mx-auto mb-4">
              {appliedRange.startDate || appliedRange.endDate || appliedSearch
                ? 'Try adjusting or clearing your search or date filter to see more responses.'
                : 'Share your form to start collecting responses and analyzing data.'}
            </p>
            {(appliedRange.startDate || appliedRange.endDate || appliedSearch) && (
              <button onClick={handleClearDateFilter} className="btn btn-secondary text-sm">
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* AI Intelligence */}
            <div className="space-y-6 mb-8">
              {/* Summary */}
              <div className={`card p-6`}>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-xl font-bold">AI Summary</h2>
                  <button
                    onClick={handleGenerateSummary}
                    disabled={generatingSummary}
                    className="btn btn-primary"
                  >
                    <FiZap className="inline mr-1" />{' '}
                    {generatingSummary ? 'Generating...' : 'Generate Summary'}
                  </button>
                </div>
                {summary ? (
                  <div className="space-y-4">
                    <p className="font-semibold text-lg">{summary.overview}</p>
                    {summary.keyInsights && summary.keyInsights.length > 0 && (
                      <div>
                        <h3 className="font-bold mb-2">Key Insights</h3>
                        <ul className="list-disc pl-5 space-y-2">
                          {summary.keyInsights.map((insight, idx) => (
                            <li key={idx}>
                              <span className="font-semibold">{insight.title}:</span>{' '}
                              {insight.explanation}
                              {insight.sentiment && (
                                <span className="text-xs opacity-70 ml-2 px-2 py-1 rounded bg-gray-500 bg-opacity-20 uppercase tracking-wider">
                                  {insight.sentiment}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {summary.caveats && summary.caveats.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-gray-500 border-opacity-30">
                        <h4 className="text-sm font-bold opacity-70">Caveats</h4>
                        <ul className="list-disc pl-5 text-sm opacity-70">
                          {summary.caveats.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="opacity-50 italic">
                    Click above to generate an AI-powered summary of responses
                  </p>
                )}
              </div>

              {/* Themes */}
              <div className={`card p-6`}>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-xl font-bold">Theme Extraction</h2>
                  <button
                    onClick={handleExtractThemes}
                    disabled={generatingThemes}
                    className="btn btn-primary"
                  >
                    <FiZap className="inline mr-1" />{' '}
                    {generatingThemes ? 'Extracting...' : 'Extract Themes'}
                  </button>
                </div>
                {themes ? (
                  themes.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {themes.map((themeItem, idx) => (
                        <div
                          key={idx}
                          className="p-5 bg-gray-50 dark:bg-surface-hover rounded-xl border border-gray-100 dark:border-border-default"
                        >
                          <div className="flex justify-between items-start mb-3">
                            <h3 className="font-bold text-lg">{themeItem.name}</h3>
                            {themeItem.sentiment && (
                              <span className="text-xs font-semibold px-2 py-1 rounded bg-white dark:bg-surface-card shadow-sm uppercase">
                                {themeItem.sentiment}
                              </span>
                            )}
                          </div>
                          <p className="text-sm opacity-90 mb-4">{themeItem.description}</p>
                          {themeItem.supportingResponses &&
                            themeItem.supportingResponses.length > 0 && (
                              <div className="text-sm opacity-70 border-t border-gray-200 dark:border-border-default pt-3">
                                <p className="font-semibold mb-2">Examples:</p>
                                <ul className="list-disc pl-4 space-y-1.5">
                                  {themeItem.supportingResponses.map((r, i) => (
                                    <li key={i} className="italic">
                                      &quot;{r}&quot;
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="opacity-70">No themes could be extracted.</p>
                  )
                ) : (
                  <p className="opacity-50 italic">Extract common themes from text responses.</p>
                )}
              </div>

              {/* Categorization */}
              <div className={`card p-6`}>
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-xl font-bold">Response Categorization</h2>
                  <button
                    onClick={handleCategorize}
                    disabled={generatingCategories}
                    className="btn btn-primary"
                  >
                    <FiZap className="inline mr-1" />{' '}
                    {generatingCategories ? 'Categorizing...' : 'Categorize'}
                  </button>
                </div>
                {categories ? (
                  <div>
                    {categories.categories && categories.categories.length > 0 && (
                      <div className="space-y-4">
                        {categories.categories.map((cat, idx) => {
                          const catItems = getCategoryItems(cat.responseIds, cat.responseIndexes);
                          return (
                            <div
                              key={idx}
                              className="p-5 bg-gray-50 dark:bg-surface-hover rounded-xl border border-gray-100 dark:border-border-default"
                            >
                              <h3 className="font-bold text-lg mb-2">
                                {cat.name}{' '}
                                <span className="opacity-70 font-normal text-sm ml-2 bg-white dark:bg-surface-card px-2 py-1 rounded-md shadow-sm">
                                  {catItems.items.length} responses
                                </span>
                              </h3>
                              <p className="text-sm opacity-90 mb-3">{cat.description}</p>
                              {catItems.items.length > 0 && (
                                <p className="text-xs opacity-70">
                                  Includes Response IDs:{' '}
                                  {catItems.items
                                    .map((item) => getResponseDisplayLabel(item, catItems.isId))
                                    .join(', ')}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {(() => {
                      const uncatItems = getCategoryItems(
                        categories.uncategorizedResponseIds,
                        categories.uncategorizedResponseIndexes
                      );
                      if (uncatItems.items.length === 0) return null;
                      return (
                        <div className="mt-4 p-5 bg-gray-50 dark:bg-surface-hover rounded-xl border border-gray-100 dark:border-border-default">
                          <h3 className="font-bold text-lg mb-2 opacity-70">Uncategorized</h3>
                          <p className="text-xs opacity-70">
                            Response IDs:{' '}
                            {uncatItems.items
                              .map((item) => getResponseDisplayLabel(item, uncatItems.isId))
                              .join(', ')}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <p className="opacity-50 italic">Categorize text responses automatically.</p>
                )}
              </div>
            </div>

            {/* Response KPI Summary & Trend */}
            {(() => {
              const summaryTotal =
                analytics?.summary?.totalResponses ??
                analytics?.totalResponses ??
                totalResponses ??
                0;
              const summaryCompleted = analytics?.summary?.completedResponses ?? summaryTotal;
              const summaryRate =
                analytics?.summary?.completionRate ?? (summaryTotal > 0 ? 100 : 0);
              const timelineData = Array.isArray(analytics?.timeline) ? analytics.timeline : [];

              return (
                <>
                  <div
                    className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8"
                    data-testid="analytics-kpi-cards"
                  >
                    <div className="card p-5">
                      <p className="text-sm opacity-70 mb-1">Total Responses</p>
                      <p className="text-3xl font-bold">{summaryTotal}</p>
                    </div>
                    <div className="card p-5">
                      <p className="text-sm opacity-70 mb-1">Completed</p>
                      <p className="text-3xl font-bold">{summaryCompleted}</p>
                    </div>
                    <div className="card p-5">
                      <p className="text-sm opacity-70 mb-1">Completion Rate</p>
                      <p className="text-3xl font-bold">{summaryRate}%</p>
                    </div>
                  </div>

                  {timelineData.length > 0 && (
                    <div className="card p-6 mb-8" data-testid="submissions-timeline-chart">
                      <h3 className="text-lg font-bold mb-4">Submissions Over Time</h3>
                      <ResponsiveContainer width="100%" height={240}>
                        <BarChart data={timelineData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                          <XAxis dataKey="date" />
                          <YAxis allowDecimals={false} />
                          <Tooltip />
                          <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </>
              );
            })()}

            {/* Analytics Charts */}
            <h2 className="text-2xl font-bold mb-6">Analytics</h2>
            <div className="space-y-8">
              {(analytics?.analytics || []).map((item) => (
                <div key={item.questionId} className={`card p-6`}>
                  <h3 className="text-lg font-bold mb-4">{item.label}</h3>
                  <p className="text-sm opacity-70 mb-4">{item.totalAnswers} answers</p>
                  {renderChart(item)}
                </div>
              ))}
            </div>

            {/* Individual Responses */}
            <div className="flex flex-wrap items-center justify-between gap-4 mt-12 mb-6">
              <h2 className="text-2xl font-bold">Individual Responses</h2>
              <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 p-1 bg-white dark:bg-surface-card">
                <button
                  type="button"
                  onClick={() => setViewMode('card')}
                  aria-label="Card view"
                  aria-pressed={viewMode === 'card'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    viewMode === 'card' ? 'bg-primary text-white' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <FiGrid size={15} />
                  <span>Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Table view"
                  aria-pressed={viewMode === 'table'}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    viewMode === 'table' ? 'bg-primary text-white' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <FiList size={15} />
                  <span>Table</span>
                </button>
              </div>
            </div>

            {responses.length > 0 &&
              (() => {
                const visibleIds = responses.map((r) => r._id);
                const allPageSelected =
                  visibleIds.length > 0 && visibleIds.every((rid) => selectedIds.includes(rid));
                const isMutating = Boolean(deletingResponseId) || bulkDeleting;

                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4 p-3 rounded-xl border bg-white dark:bg-surface-card shadow-sm">
                    <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        disabled={isMutating}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(visibleIds);
                          } else {
                            setSelectedIds([]);
                          }
                        }}
                        aria-label="Select all on page"
                        className="rounded border-gray-300"
                      />
                      <span>Select all on page</span>
                    </label>

                    {selectedIds.length > 0 && (
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium opacity-80">
                          {selectedIds.length} selected
                        </span>
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => setSelectedIds([])}
                          className="text-sm opacity-70 hover:opacity-100 underline disabled:opacity-50"
                        >
                          Clear selection
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => setBulkDeleteOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          <FiTrash2 size={14} />
                          <span>Delete Selected ({selectedIds.length})</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

            <div className="space-y-4">
              {viewMode === 'table' ? (
                <div className="card overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 text-sm opacity-75">
                        <th className="py-3 px-4 w-10">
                          <span className="sr-only">Select</span>
                        </th>
                        <th className="py-3 px-4">#</th>
                        <th className="py-3 px-4">Submitted</th>
                        {(form?.questions || []).slice(0, 4).map((q) => (
                          <th key={q._id || q.id} className="py-3 px-4 max-w-[200px] truncate">
                            {q.label}
                          </th>
                        ))}
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {responses.map((response, index) => {
                        const isSelected = selectedIds.includes(response._id);
                        const isMutating = Boolean(deletingResponseId) || bulkDeleting;
                        const tableQuestions = (form?.questions || []).slice(0, 4);

                        return (
                          <tr
                            key={response._id}
                            className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40"
                          >
                            <td className="py-3 px-4">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={isMutating}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedIds((prev) =>
                                      prev.includes(response._id) ? prev : [...prev, response._id]
                                    );
                                  } else {
                                    setSelectedIds((prev) =>
                                      prev.filter((item) => item !== response._id)
                                    );
                                  }
                                }}
                                aria-label={`Select response #${getResponseNumber(response, index)}`}
                                className="rounded border-gray-300"
                              />
                            </td>
                            <td className="py-3 px-4 font-medium">
                              #{getResponseNumber(response, index)}
                            </td>
                            <td className="py-3 px-4 text-sm opacity-70 whitespace-nowrap">
                              {new Date(response.createdAt).toLocaleString()}
                            </td>
                            {tableQuestions.map((q) => {
                              const qId = String(q._id || q.id);
                              const ans = (response.answers || []).find(
                                (a) => getQuestionId(a.questionId) === qId
                              );
                              return (
                                <td key={qId} className="py-3 px-4 text-sm max-w-[220px] truncate">
                                  {ans
                                    ? renderAnswerContent(
                                        ans,
                                        response,
                                        id || form?._id,
                                        setPreviewFile
                                      )
                                    : '—'}
                                </td>
                              );
                            })}
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => {
                                  if (isMutating) return;
                                  setPendingDeleteResponseId(response._id);
                                }}
                                className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-700 disabled:opacity-50 dark:text-red-400 dark:hover:text-red-300"
                                aria-label={`Delete response #${getResponseNumber(response, index)}`}
                              >
                                <FiTrash2 size={15} />
                                <span>
                                  {deletingResponseId === response._id ? 'Deleting...' : 'Delete'}
                                </span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                responses.map((response, index) => {
                  const isSelected = selectedIds.includes(response._id);
                  const isMutating = Boolean(deletingResponseId) || bulkDeleting;

                  return (
                    <div key={response._id} className={`card p-6`}>
                      <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={isMutating}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds((prev) =>
                                  prev.includes(response._id) ? prev : [...prev, response._id]
                                );
                              } else {
                                setSelectedIds((prev) =>
                                  prev.filter((item) => item !== response._id)
                                );
                              }
                            }}
                            aria-label={`Select response #${getResponseNumber(response, index)}`}
                            className="rounded border-gray-300"
                          />
                          <h3 className="font-bold">
                            Response #{getResponseNumber(response, index)}
                          </h3>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm opacity-70">
                            {new Date(response.createdAt).toLocaleString()}
                          </span>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => {
                              if (isMutating) return;
                              setPendingDeleteResponseId(response._id);
                            }}
                            className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-700 disabled:opacity-50 dark:text-red-400 dark:hover:text-red-300"
                            aria-label={`Delete response #${getResponseNumber(response, index)}`}
                          >
                            <FiTrash2 size={15} />
                            <span>
                              {deletingResponseId === response._id ? 'Deleting...' : 'Delete'}
                            </span>
                          </button>
                        </div>
                      </div>
                      <div className="space-y-3">
                        {response.answers.map((answer, ansIndex) => (
                          <div key={answer._id || getQuestionId(answer.questionId) || ansIndex}>
                            <p className="font-medium text-sm opacity-70 mb-1">
                              {answer.questionId?.label || 'Question'}
                            </p>
                            <div className="text-base">
                              {renderAnswerContent(
                                answer,
                                response,
                                id || form?._id,
                                setPreviewFile
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}

              {totalPages > 1 && (
                <div className="flex justify-between items-center mt-8 p-4 bg-white dark:bg-surface-card rounded-xl border shadow-sm">
                  <button
                    disabled={page === 1 || Boolean(deletingResponseId) || bulkDeleting}
                    onClick={() => fetchResponses(page - 1)}
                    className="btn btn-secondary"
                  >
                    Previous
                  </button>
                  <span className="opacity-70 font-medium">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    disabled={page === totalPages || Boolean(deletingResponseId) || bulkDeleting}
                    onClick={() => fetchResponses(page + 1)}
                    className="btn btn-secondary"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        isOpen={Boolean(pendingDeleteResponseId)}
        title="Delete Response"
        description="Delete this response? This action cannot be undone."
        confirmLabel="Delete"
        isLoading={Boolean(deletingResponseId)}
        onConfirm={async () => {
          if (!pendingDeleteResponseId || deletingResponseId) return;
          const targetId = pendingDeleteResponseId;
          setDeletingResponseId(targetId);
          try {
            await api.delete(`/api/responses/${id}/${targetId}`);
            toast.success('Response deleted');
            setPendingDeleteResponseId(null);
            await refreshAfterDeletion(1);
          } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to delete response.');
          } finally {
            setDeletingResponseId(null);
          }
        }}
        onCancel={() => !deletingResponseId && setPendingDeleteResponseId(null)}
      />
      <ConfirmDialog
        isOpen={bulkDeleteOpen}
        title="Delete Selected Responses"
        description={`Delete ${selectedIds.length} selected response${selectedIds.length === 1 ? '' : 's'}? This action cannot be undone.`}
        confirmLabel="Delete Selected"
        isLoading={bulkDeleting}
        onConfirm={async () => {
          if (selectedIds.length === 0 || bulkDeleting) return;
          const targetIds = [...selectedIds];
          setBulkDeleting(true);
          try {
            const res = await api.post(`/api/responses/${id}/bulk-delete`, {
              responseIds: targetIds
            });
            const deletedCount = res.data?.data?.deletedCount ?? targetIds.length;
            toast.success(`${deletedCount} response${deletedCount === 1 ? '' : 's'} deleted`);
            setBulkDeleteOpen(false);
            await refreshAfterDeletion(deletedCount);
          } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to delete selected responses.');
          } finally {
            setBulkDeleting(false);
          }
        }}
        onCancel={() => !bulkDeleting && setBulkDeleteOpen(false)}
      />
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
};

export default Responses;
