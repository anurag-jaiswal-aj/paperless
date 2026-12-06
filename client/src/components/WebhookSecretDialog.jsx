import { useEffect, useState } from 'react';
import { FiCheck, FiCopy, FiKey, FiX } from 'react-icons/fi';

const WebhookSecretDialog = ({ isOpen, secret, title = 'Webhook Signing Secret', onClose }) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setCopied(false);
        setCopyError('');
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !secret) return null;

  const handleCopy = async () => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError('Unable to copy automatically. Please copy the secret manually.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="webhook-secret-dialog-title"
        aria-describedby="webhook-secret-dialog-desc"
        className="card w-full max-w-lg p-6 space-y-4 bg-white dark:bg-surface-primary border border-gray-200 dark:border-border-default"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FiKey size={18} />
            <h3 id="webhook-secret-dialog-title" className="text-lg font-semibold">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close secret dialog"
            className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stitch-primary"
          >
            <FiX size={18} />
          </button>
        </div>

        <p id="webhook-secret-dialog-desc" className="text-sm opacity-80">
          Copy this signing secret now. For your security,{' '}
          <strong>you will not be able to view this secret again</strong> after closing this dialog.
        </p>

        <div className="flex items-center gap-2 p-3 rounded border border-gray-200 dark:border-border-default bg-gray-50 dark:bg-surface-secondary">
          <code className="flex-1 text-xs font-mono break-all select-all">{secret}</code>
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy webhook secret"
            className="btn btn-secondary text-xs py-1.5 px-3 shrink-0"
          >
            {copied ? (
              <>
                <FiCheck size={14} /> Copied
              </>
            ) : (
              <>
                <FiCopy size={14} /> Copy
              </>
            )}
          </button>
        </div>

        {copied && (
          <p role="status" aria-live="polite" className="text-xs font-medium">
            Webhook secret copied to clipboard.
          </p>
        )}
        {copyError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {copyError}
          </p>
        )}

        <div className="flex justify-end pt-2">
          <button type="button" onClick={onClose} className="btn btn-primary text-sm py-1.5 px-4">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default WebhookSecretDialog;
