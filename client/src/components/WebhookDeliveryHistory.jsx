import { FiRefreshCw, FiX } from 'react-icons/fi';
import Loader from './Loader';

const STATUS_LABELS = {
  delivered: 'Delivered',
  retrying: 'Retrying',
  failed: 'Failed',
  cancelled: 'Cancelled',
  pending: 'Pending',
  processing: 'Processing'
};

const WebhookDeliveryHistory = ({ webhook, deliveries, loading, error, onRefresh, onClose }) => {
  if (!webhook) return null;

  return (
    <div className="border-t border-gray-200 dark:border-border-default pt-4 mt-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold">Delivery History</h4>
          <p className="text-xs opacity-70 font-mono break-all">{webhook.url}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh delivery history"
            className="btn btn-secondary text-xs py-1 px-2.5"
          >
            <FiRefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delivery history"
            className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-surface-secondary"
          >
            <FiX size={16} />
          </button>
        </div>
      </div>

      {loading ? (
        <Loader size="sm" />
      ) : error ? (
        <div
          role="alert"
          className="p-3 rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-xs text-red-700 dark:text-red-400"
        >
          {error}
        </div>
      ) : deliveries.length === 0 ? (
        <p className="text-xs opacity-70 py-4 text-center">
          No deliveries recorded yet for this webhook.
        </p>
      ) : (
        <div className="overflow-x-auto border border-gray-200 dark:border-border-default rounded">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 dark:bg-surface-secondary border-b border-gray-200 dark:border-border-default">
              <tr>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium">Event</th>
                <th className="py-2 px-3 font-medium">HTTP</th>
                <th className="py-2 px-3 font-medium">Attempts</th>
                <th className="py-2 px-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-border-default">
              {deliveries.map((d) => (
                <tr key={d._id || d.eventId}>
                  <td className="py-2 px-3 font-medium whitespace-nowrap">
                    {STATUS_LABELS[d.status] || d.status}
                  </td>
                  <td className="py-2 px-3 font-mono whitespace-nowrap">
                    {d.eventType}
                    <div className="opacity-60 text-[11px]">{d.eventId}</div>
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {d.lastHttpStatus != null ? d.lastHttpStatus : '—'}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {d.attemptCount ?? 0} / {d.maxAttempts ?? 5}
                  </td>
                  <td className="py-2 px-3 max-w-xs break-words">
                    {d.failureReason || (d.status === 'delivered' ? 'OK' : '—')}
                    {d.status === 'retrying' && d.nextAttemptAt && (
                      <div className="opacity-70 text-[11px]">
                        Next retry: {new Date(d.nextAttemptAt).toLocaleString()}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default WebhookDeliveryHistory;
