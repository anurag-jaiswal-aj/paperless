import { useEffect, useState } from 'react';
import { FiDownload, FiX } from 'react-icons/fi';

export const PREVIEWABLE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain'
]);

export function isPreviewableMimeType(mimeType) {
  return typeof mimeType === 'string' && PREVIEWABLE_MIME_TYPES.has(mimeType.toLowerCase());
}

export default function FilePreviewModal({ file, onClose }) {
  const [errorUrl, setErrorUrl] = useState(null);

  useEffect(() => {
    if (!file) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [file, onClose]);

  if (!file) return null;

  const { fileName, mimeType, downloadUrl, inlineUrl } = file;
  const hasError = errorUrl === inlineUrl;
  const lowerMime = (mimeType || '').toLowerCase();
  const isImage = lowerMime.startsWith('image/');
  const isPdf = lowerMime === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-preview-title"
    >
      <div className="bg-white dark:bg-surface-card border border-gray-200 dark:border-gray-800 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
          <h2 id="file-preview-title" className="font-semibold text-base truncate pr-4">
            {fileName}
          </h2>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline font-medium"
            >
              <FiDownload size={15} />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <FiX size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-gray-50 dark:bg-black/30 min-h-[300px]">
          {hasError ? (
            <div className="text-center py-8">
              <p className="text-sm opacity-75 mb-3">
                Unable to render inline preview for this file.
              </p>
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
              >
                Download File
              </a>
            </div>
          ) : isImage ? (
            <img
              src={inlineUrl}
              alt={fileName}
              onError={() => setErrorUrl(inlineUrl)}
              className="max-w-full max-h-[72vh] object-contain rounded"
            />
          ) : isPdf ? (
            <iframe
              src={inlineUrl}
              title={fileName}
              onError={() => setErrorUrl(inlineUrl)}
              className="w-full h-[72vh] border-0 rounded bg-white"
            />
          ) : (
            <iframe
              src={inlineUrl}
              title={fileName}
              onError={() => setErrorUrl(inlineUrl)}
              className="w-full h-[60vh] border-0 rounded bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
