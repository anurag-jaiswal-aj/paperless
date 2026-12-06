import { describe, it, expect } from 'vitest';
import { parseUtcDateOnly, buildDateRangeFilter } from './dateRange.js';

describe('dateRange utility (M10.2 Boundary Hardening)', () => {
  describe('parseUtcDateOnly', () => {
    it('returns null for non-string inputs', () => {
      expect(parseUtcDateOnly(null)).toBeNull();
      expect(parseUtcDateOnly(undefined)).toBeNull();
      expect(parseUtcDateOnly(12345)).toBeNull();
      expect(parseUtcDateOnly(['2026-05-01'])).toBeNull();
      expect(parseUtcDateOnly({ date: '2026-05-01' })).toBeNull();
      expect(parseUtcDateOnly(true)).toBeNull();
    });

    it('returns null for non-YYYY-MM-DD strings', () => {
      expect(parseUtcDateOnly('')).toBeNull();
      expect(parseUtcDateOnly('   ')).toBeNull();
      expect(parseUtcDateOnly('invalid')).toBeNull();
      expect(parseUtcDateOnly('2026/05/01')).toBeNull();
      expect(parseUtcDateOnly('2026-5-1')).toBeNull();
      expect(parseUtcDateOnly('2026-05-01T00:00:00.000Z')).toBeNull();
    });

    it('parses valid UTC date-only strings', () => {
      const d = parseUtcDateOnly('2026-06-15');
      expect(d).toBeInstanceOf(Date);
      expect(d.toISOString()).toBe('2026-06-15T00:00:00.000Z');
    });

    it('validates leap years accurately', () => {
      // 2024 is a leap year
      const leap = parseUtcDateOnly('2024-02-29');
      expect(leap).toBeInstanceOf(Date);
      expect(leap.toISOString()).toBe('2024-02-29T00:00:00.000Z');

      // 2026 is NOT a leap year -> NaN
      expect(Number.isNaN(parseUtcDateOnly('2026-02-29'))).toBe(true);
    });

    it('returns NaN for invalid calendar days and months', () => {
      expect(Number.isNaN(parseUtcDateOnly('2026-02-30'))).toBe(true);
      expect(Number.isNaN(parseUtcDateOnly('2026-04-31'))).toBe(true);
      expect(Number.isNaN(parseUtcDateOnly('2026-13-01'))).toBe(true);
      expect(Number.isNaN(parseUtcDateOnly('2026-00-01'))).toBe(true);
    });
  });

  describe('buildDateRangeFilter', () => {
    it('returns { filter: null } when both dates are omitted or empty strings', () => {
      expect(buildDateRangeFilter(undefined, undefined)).toEqual({ filter: null });
      expect(buildDateRangeFilter(null, null)).toEqual({ filter: null });
      expect(buildDateRangeFilter('', '')).toEqual({ filter: null });
      expect(buildDateRangeFilter('   ', '   ')).toEqual({ filter: null });
    });

    it('rejects non-string query parameter types with explicit error', () => {
      expect(buildDateRangeFilter(['2026-01-01'], '2026-01-02')).toEqual({
        error: 'Invalid startDate parameter: must be a string'
      });
      expect(buildDateRangeFilter('2026-01-01', ['2026-01-02'])).toEqual({
        error: 'Invalid endDate parameter: must be a string'
      });
      expect(buildDateRangeFilter({ date: '2026-01-01' }, undefined)).toEqual({
        error: 'Invalid startDate parameter: must be a string'
      });
      expect(buildDateRangeFilter(undefined, { $gt: '2026-01-01' })).toEqual({
        error: 'Invalid endDate parameter: must be a string'
      });
      expect(buildDateRangeFilter(12345, undefined)).toEqual({
        error: 'Invalid startDate parameter: must be a string'
      });
      expect(buildDateRangeFilter(undefined, true)).toEqual({
        error: 'Invalid endDate parameter: must be a string'
      });
    });

    it('rejects invalid date strings', () => {
      expect(buildDateRangeFilter('not-a-date', undefined)).toEqual({
        error: 'Invalid startDate parameter'
      });
      expect(buildDateRangeFilter(undefined, '2026-02-30')).toEqual({
        error: 'Invalid endDate parameter'
      });
      // Rejects pure numeric string (e.g. "12345")
      expect(buildDateRangeFilter('12345', undefined)).toEqual({
        error: 'Invalid startDate parameter'
      });
      // Rejects invalid calendar date inside ISO timestamp (e.g. 2026-02-30T00:00:00Z)
      expect(buildDateRangeFilter('2026-02-30T00:00:00.000Z', undefined)).toEqual({
        error: 'Invalid startDate parameter'
      });
      // Rejects timestamp lacking timezone offset
      expect(buildDateRangeFilter('2026-06-01T12:00:00', undefined)).toEqual({
        error: 'Invalid startDate parameter'
      });
    });

    it('constructs start-only filter with $gte at UTC midnight', () => {
      const res = buildDateRangeFilter('2026-06-01', undefined);
      expect(res.error).toBeUndefined();
      expect(res.filter).toEqual({
        $gte: new Date('2026-06-01T00:00:00.000Z')
      });
    });

    it('constructs end-only date-only filter with half-open $lt at next-day midnight', () => {
      const res = buildDateRangeFilter(undefined, '2026-06-30');
      expect(res.error).toBeUndefined();
      expect(res.filter).toEqual({
        $lt: new Date('2026-07-01T00:00:00.000Z')
      });
    });

    it('constructs end-only ISO filter with $lte at specified timestamp', () => {
      const res = buildDateRangeFilter(undefined, '2026-06-30T15:30:00.000Z');
      expect(res.error).toBeUndefined();
      expect(res.filter).toEqual({
        $lte: new Date('2026-06-30T15:30:00.000Z')
      });
    });

    it('constructs range filter with both dates (date-only)', () => {
      const res = buildDateRangeFilter('2026-06-01', '2026-06-30');
      expect(res.error).toBeUndefined();
      expect(res.filter).toEqual({
        $gte: new Date('2026-06-01T00:00:00.000Z'),
        $lt: new Date('2026-07-01T00:00:00.000Z')
      });
    });

    it('allows same-day date-only start and end', () => {
      const res = buildDateRangeFilter('2026-06-01', '2026-06-01');
      expect(res.error).toBeUndefined();
      expect(res.filter).toEqual({
        $gte: new Date('2026-06-01T00:00:00.000Z'),
        $lt: new Date('2026-06-02T00:00:00.000Z')
      });
    });

    it('rejects reversed date ranges', () => {
      const res = buildDateRangeFilter('2026-06-02', '2026-06-01');
      expect(res.error).toBe('startDate cannot be after endDate');

      const resIso = buildDateRangeFilter('2026-06-01T12:00:00.000Z', '2026-06-01T11:59:59.000Z');
      expect(resIso.error).toBe('startDate cannot be after endDate');
    });
  });
});
