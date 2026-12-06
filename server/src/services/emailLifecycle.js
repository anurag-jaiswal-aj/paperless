import { logger } from '../utils/logger.js';

const activeTasks = new Set();
let accepting = true;

/**
 * Track an asynchronous email task so it can be drained during graceful shutdown.
 *
 * @param {(signal: AbortSignal) => Promise<unknown> | unknown} fn
 * @returns {{ accepted: boolean, promise: Promise<{ status: 'fulfilled', value: unknown } | { status: 'rejected', error: unknown }> | null }}
 */
export function trackEmailTask(fn) {
  if (!accepting) {
    return { accepted: false, promise: null };
  }

  const controller = new AbortController();
  const task = { promise: null, controller };
  activeTasks.add(task);

  const promise = Promise.resolve()
    .then(() => fn(controller.signal))
    .then(
      (value) => ({ status: 'fulfilled', value }),
      (error) => {
        logger.warn('email_lifecycle.task_failed', error);
        return { status: 'rejected', error };
      }
    )
    .finally(() => {
      activeTasks.delete(task);
    });

  task.promise = promise;

  return { accepted: true, promise };
}

/**
 * Stop accepting new email tasks and wait up to `timeoutMs` for active tasks to settle.
 * Any tasks still running after the deadline have their AbortController aborted.
 *
 * @param {number} [timeoutMs=5000]
 * @returns {Promise<{ drained: boolean, remaining: number }>}
 */
export async function drainEmailTasks(timeoutMs = 5000) {
  accepting = false;

  if (activeTasks.size === 0) {
    return { drained: true, remaining: 0 };
  }

  let timerId = null;
  const timeoutPromise = new Promise((resolve) => {
    timerId = setTimeout(() => resolve('timeout'), timeoutMs);
  });

  const allTasksPromise = Promise.allSettled(Array.from(activeTasks, (task) => task.promise)).then(
    () => 'settled'
  );

  try {
    await Promise.race([allTasksPromise, timeoutPromise]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }

  if (activeTasks.size === 0) {
    return { drained: true, remaining: 0 };
  }

  for (const task of activeTasks) {
    task.controller.abort();
  }

  return { drained: false, remaining: activeTasks.size };
}

/**
 * Return current email lifecycle status.
 *
 * @returns {{ accepting: boolean, activeCount: number }}
 */
export function getEmailLifecycleStatus() {
  return {
    accepting,
    activeCount: activeTasks.size
  };
}

/**
 * Reset email lifecycle state (for tests).
 */
export function resetEmailLifecycle() {
  accepting = true;
  for (const task of activeTasks) {
    task.controller.abort();
  }
  activeTasks.clear();
}
