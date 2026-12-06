import { describe, it, expect, beforeEach } from 'vitest';
import {
  trackEmailTask,
  drainEmailTasks,
  getEmailLifecycleStatus,
  resetEmailLifecycle
} from './emailLifecycle.js';

describe('emailLifecycle', () => {
  beforeEach(() => {
    resetEmailLifecycle();
  });

  it('tracks successful completion and cleans up activeCount', async () => {
    const { accepted, promise } = trackEmailTask(async () => 'sent');
    expect(accepted).toBe(true);
    expect(getEmailLifecycleStatus()).toEqual({ accepting: true, activeCount: 1 });

    const result = await promise;
    expect(result).toEqual({ status: 'fulfilled', value: 'sent' });
    expect(getEmailLifecycleStatus()).toEqual({ accepting: true, activeCount: 0 });
  });

  it('catches provider rejection without unhandledRejection and cleans up activeCount', async () => {
    const err = new Error('SMTP connection refused');
    const { accepted, promise } = trackEmailTask(async () => {
      throw err;
    });
    expect(accepted).toBe(true);

    const result = await promise;
    expect(result).toEqual({ status: 'rejected', error: err });
    expect(getEmailLifecycleStatus()).toEqual({ accepting: true, activeCount: 0 });
  });

  it('catches synchronous throw from task function and cleans up activeCount', async () => {
    const err = new Error('Sync failure');
    const { accepted, promise } = trackEmailTask(() => {
      throw err;
    });
    expect(accepted).toBe(true);

    const result = await promise;
    expect(result).toEqual({ status: 'rejected', error: err });
    expect(getEmailLifecycleStatus()).toEqual({ accepting: true, activeCount: 0 });
  });

  it('tracks multiple concurrent tasks independently and cleans up all counters', async () => {
    let resolveFirst;
    let resolveSecond;

    const first = trackEmailTask(
      () =>
        new Promise((r) => {
          resolveFirst = r;
        })
    );
    const second = trackEmailTask(
      () =>
        new Promise((r) => {
          resolveSecond = r;
        })
    );

    expect(first.accepted).toBe(true);
    expect(second.accepted).toBe(true);
    expect(getEmailLifecycleStatus().activeCount).toBe(2);

    await Promise.resolve();
    resolveFirst('first-done');
    expect(await first.promise).toEqual({ status: 'fulfilled', value: 'first-done' });
    expect(getEmailLifecycleStatus().activeCount).toBe(1);

    resolveSecond('second-done');
    expect(await second.promise).toEqual({ status: 'fulfilled', value: 'second-done' });
    expect(getEmailLifecycleStatus().activeCount).toBe(0);
  });

  it('rejects new work after drain begins', async () => {
    const drainResult = await drainEmailTasks(100);
    expect(drainResult).toEqual({ drained: true, remaining: 0 });
    expect(getEmailLifecycleStatus()).toEqual({ accepting: false, activeCount: 0 });

    let called = false;
    const rejected = trackEmailTask(() => {
      called = true;
    });
    expect(rejected).toEqual({ accepted: false, promise: null });
    expect(called).toBe(false);
  });

  it('drains active tasks before deadline', async () => {
    const task = trackEmailTask(
      () => new Promise((resolve) => setTimeout(() => resolve('ok'), 20))
    );
    expect(task.accepted).toBe(true);

    const drainResult = await drainEmailTasks(500);
    expect(drainResult).toEqual({ drained: true, remaining: 0 });
    expect(getEmailLifecycleStatus()).toEqual({ accepting: false, activeCount: 0 });
  });

  it('aborts remaining tasks when drain times out', async () => {
    let observedSignal = null;
    let abortedEventFired = false;

    const task = trackEmailTask(
      (signal) =>
        new Promise((resolve) => {
          observedSignal = signal;
          signal.addEventListener('abort', () => {
            abortedEventFired = true;
            resolve('aborted');
          });
        })
    );
    expect(task.accepted).toBe(true);

    const drainResult = await drainEmailTasks(30);
    expect(drainResult).toEqual({ drained: false, remaining: 1 });
    expect(observedSignal?.aborted).toBe(true);
    expect(abortedEventFired).toBe(true);

    await task.promise;
    expect(getEmailLifecycleStatus()).toEqual({ accepting: false, activeCount: 0 });
  });

  it('resets accepting state and aborts/clears active tasks on resetEmailLifecycle', async () => {
    let aborted = false;
    trackEmailTask(
      (signal) =>
        new Promise(() => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
        })
    );

    await Promise.resolve();
    expect(getEmailLifecycleStatus().activeCount).toBe(1);
    resetEmailLifecycle();

    expect(aborted).toBe(true);
    expect(getEmailLifecycleStatus()).toEqual({ accepting: true, activeCount: 0 });
  });
});
