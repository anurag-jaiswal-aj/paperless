/**
 * Shared UTC Date-Range Filtering Utility for Paperless (M7 / M7.1 / M10 / M10.2)
 *
 * Enforces:
 * - Date-only YYYY-MM-DD values use UTC calendar-day semantics.
 * - Start date is inclusive ($gte: 00:00:00.000Z).
 * - End date is inclusive at calendar-day level ($lt: 00:00:00.000Z next day for date-only, $lte for ISO timestamps).
 * - Invalid calendar dates (e.g. 2026-02-30) are rejected with error.
 * - Reversed ranges (startDate > endDate) are rejected with error.
 * - Non-string query parameters (arrays, objects, numbers, booleans) fail closed with error.
 * - Missing or empty string parameters preserve unfiltered behaviour.
 */

export const parseUtcDateOnly = (str) => {
  if (typeof str !== 'string') return null;
  const match = str.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return NaN;
  }
  return d;
};

/**
 * Validates and parses a date parameter into a Date object or null.
 * Rejects non-strings and invalid dates.
 * Empty/whitespace strings and undefined/null return null (unfiltered).
 */
const parseDateParam = (param, paramName) => {
  if (param === undefined || param === null) {
    return { date: null };
  }
  if (typeof param !== 'string') {
    return { error: `Invalid ${paramName} parameter: must be a string` };
  }
  const trimmed = param.trim();
  if (trimmed === '') {
    return { date: null };
  }

  const parsedDateOnly = parseUtcDateOnly(trimmed);
  if (Number.isNaN(parsedDateOnly)) {
    return { error: `Invalid ${paramName} parameter` };
  }
  if (parsedDateOnly instanceof Date) {
    return { date: parsedDateOnly, isDateOnly: true };
  }

  // ISO timestamp validation with strict format and UTC calendar-day roundtrip
  const isoMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(?:Z|([+-]\d{2}:\d{2}))$/i
  );
  if (!isoMatch) {
    return { error: `Invalid ${paramName} parameter` };
  }
  const year = Number(isoMatch[1]);
  const month = Number(isoMatch[2]);
  const day = Number(isoMatch[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return { error: `Invalid ${paramName} parameter` };
  }

  const parsedIso = new Date(trimmed);
  if (Number.isNaN(parsedIso.getTime())) {
    return { error: `Invalid ${paramName} parameter` };
  }
  return { date: parsedIso, isDateOnly: false };
};

export const buildDateRangeFilter = (startDate, endDate) => {
  const startResult = parseDateParam(startDate, 'startDate');
  if (startResult.error) {
    return { error: startResult.error };
  }

  const endResult = parseDateParam(endDate, 'endDate');
  if (endResult.error) {
    return { error: endResult.error };
  }

  const start = startResult.date;
  const end = endResult.date;

  if (!start && !end) {
    return { filter: null };
  }

  const filter = {};
  let endExclusive = null;
  let endInclusive = null;

  if (start) {
    filter.$gte = start;
  }

  if (end) {
    if (endResult.isDateOnly) {
      endExclusive = new Date(end.getTime() + 24 * 60 * 60 * 1000);
      filter.$lt = endExclusive;
    } else {
      endInclusive = end;
      filter.$lte = endInclusive;
    }
  }

  if (start && endExclusive && start >= endExclusive) {
    return { error: 'startDate cannot be after endDate' };
  }
  if (start && endInclusive && start > endInclusive) {
    return { error: 'startDate cannot be after endDate' };
  }

  return { filter };
};
