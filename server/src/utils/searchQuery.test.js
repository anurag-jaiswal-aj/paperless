import { describe, it, expect } from 'vitest';
import {
  MAX_SEARCH_LENGTH,
  escapeRegex,
  parseSearchParam,
  buildSearchFilter
} from './searchQuery.js';

describe('searchQuery utility (M11)', () => {
  describe('escapeRegex', () => {
    it('escapes all regex metacharacters', () => {
      const special = '.*+?^${}()|[]\\';
      expect(escapeRegex(special)).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');
    });

    it('preserves ordinary text and unicode', () => {
      expect(escapeRegex('hello world 123 café')).toBe('hello world 123 café');
    });
  });

  describe('parseSearchParam', () => {
    it('returns null for missing or empty/whitespace strings', () => {
      expect(parseSearchParam(undefined)).toEqual({ searchTerm: null });
      expect(parseSearchParam(null)).toEqual({ searchTerm: null });
      expect(parseSearchParam('')).toEqual({ searchTerm: null });
      expect(parseSearchParam('   \t\n  ')).toEqual({ searchTerm: null });
    });

    it('trims valid strings', () => {
      expect(parseSearchParam('  refund request  ')).toEqual({ searchTerm: 'refund request' });
    });

    it('rejects non-string values', () => {
      expect(parseSearchParam(['a', 'b'])).toEqual({
        error: 'Invalid search parameter: must be a string'
      });
      expect(parseSearchParam({ $regex: '.*' })).toEqual({
        error: 'Invalid search parameter: must be a string'
      });
      expect(parseSearchParam(123)).toEqual({
        error: 'Invalid search parameter: must be a string'
      });
      expect(parseSearchParam(true)).toEqual({
        error: 'Invalid search parameter: must be a string'
      });
    });

    it('rejects null bytes (standalone, embedded, multiple, and adjacent to regex metacharacters)', () => {
      expect(parseSearchParam('\0')).toEqual({
        error: 'Invalid search parameter: null bytes are not allowed'
      });
      expect(parseSearchParam('refund\0request')).toEqual({
        error: 'Invalid search parameter: null bytes are not allowed'
      });
      expect(parseSearchParam('\0foo\0bar\0')).toEqual({
        error: 'Invalid search parameter: null bytes are not allowed'
      });
      expect(parseSearchParam('.*\0$')).toEqual({
        error: 'Invalid search parameter: null bytes are not allowed'
      });
    });

    it('rejects strings exceeding MAX_SEARCH_LENGTH after trimming', () => {
      const validMax = 'a'.repeat(MAX_SEARCH_LENGTH);
      expect(parseSearchParam(`  ${validMax}  `)).toEqual({ searchTerm: validMax });

      const tooLong = 'a'.repeat(MAX_SEARCH_LENGTH + 1);
      expect(parseSearchParam(tooLong)).toEqual({
        error: `search parameter cannot exceed ${MAX_SEARCH_LENGTH} characters`
      });
    });
  });

  describe('buildSearchFilter', () => {
    it('returns { filter: null } when search is omitted or empty', () => {
      expect(buildSearchFilter(undefined)).toEqual({ filter: null });
      expect(buildSearchFilter('')).toEqual({ filter: null });
      expect(buildSearchFilter('   ')).toEqual({ filter: null });
    });

    it('builds case-insensitive literal regex filter on answers.value including unicode and special chars', () => {
      const res = buildSearchFilter('  price ($100)?  ');
      expect(res.error).toBeUndefined();
      expect(res.filter).toEqual({
        'answers.value': {
          $regex: 'price \\(\\$100\\)\\?',
          $options: 'i'
        }
      });

      const unicodeRes = buildSearchFilter('café (€100) + résumé?');
      expect(unicodeRes.error).toBeUndefined();
      expect(unicodeRes.filter).toEqual({
        'answers.value': {
          $regex: 'café \\(€100\\) \\+ résumé\\?',
          $options: 'i'
        }
      });
    });

    it('propagates validation errors', () => {
      expect(buildSearchFilter(['a'])).toEqual({
        error: 'Invalid search parameter: must be a string'
      });
      expect(buildSearchFilter('x'.repeat(MAX_SEARCH_LENGTH + 1))).toEqual({
        error: `search parameter cannot exceed ${MAX_SEARCH_LENGTH} characters`
      });
    });
  });
});
