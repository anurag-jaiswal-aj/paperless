import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { FiCheckCircle, FiAlertCircle, FiAlertTriangle, FiInfo, FiX } from 'react-icons/fi';

const ToastContext = createContext(null);

const NOOP_TOAST = {
  showToast: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
  dismissToast: () => {}
};

const TYPE_STYLES = {
  success:
    'bg-green-50 border-green-300 text-green-900 dark:bg-green-950/90 dark:border-green-800 dark:text-green-100',
  error:
    'bg-red-50 border-red-300 text-red-900 dark:bg-red-950/90 dark:border-red-800 dark:text-red-100',
  warning:
    'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/90 dark:border-amber-800 dark:text-amber-100',
  info: 'bg-blue-50 border-blue-300 text-blue-900 dark:bg-blue-950/90 dark:border-blue-800 dark:text-blue-100'
};

const TYPE_ICONS = {
  success: FiCheckCircle,
  error: FiAlertCircle,
  warning: FiAlertTriangle,
  info: FiInfo
};

export function ToastProvider({ children, durationMs = 4000 }) {
  const [toasts, setToasts] = useState([]);
  const lastShownRef = useRef({ key: '', time: 0 });

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'info') => {
      if (!message) return;
      const now = Date.now();
      const dedupeKey = `${type}:${message}`;
      if (lastShownRef.current.key === dedupeKey && now - lastShownRef.current.time < 1000) {
        return;
      }
      lastShownRef.current = { key: dedupeKey, time: now };

      const id = `${now}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev, { id, message, type }]);

      if (durationMs > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, durationMs);
      }
    },
    [dismissToast, durationMs]
  );

  const value = useMemo(
    () => ({
      showToast,
      dismissToast,
      success: (msg) => showToast(msg, 'success'),
      error: (msg) => showToast(msg, 'error'),
      warning: (msg) => showToast(msg, 'warning'),
      info: (msg) => showToast(msg, 'info')
    }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const Icon = TYPE_ICONS[toast.type] || FiInfo;
          const styleClass = TYPE_STYLES[toast.type] || TYPE_STYLES.info;
          return (
            <div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-lg border shadow-lg text-sm ${styleClass}`}
            >
              <Icon className="shrink-0 mt-0.5" size={16} aria-hidden="true" />
              <span className="flex-1 break-words">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="shrink-0 opacity-70 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-current rounded"
              >
                <FiX size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext) || NOOP_TOAST;
}
