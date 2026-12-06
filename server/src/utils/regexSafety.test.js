import { describe, it, expect } from 'vitest';
import { validateSafeRegexPattern, MAX_REGEX_PATTERN_LENGTH } from './regexSafety.js';

describe('validateSafeRegexPattern (M6.2)', () => {
  it('accepts safe anchors, character classes, escaped chars, alternation, and single-atom quantifiers', () => {
    const safePatterns = [
      '^[A-Z0-9]+$',
      '^\\d{3}-\\d{4}$',
      '^(yes|no|maybe)$',
      '^[a-zA-Z_][a-zA-Z0-9_]{2,15}$',
      '^\\w+@example\\.com$',
      ''
    ];
    for (const p of safePatterns) {
      expect(validateSafeRegexPattern(p).valid).toBe(true);
    }
  });

  it('rejects quantified groups, nested repetition, and overlapping quantified alternations', () => {
    const unsafePatterns = ['(a+)+$', '(a|a)+$', '(a|ab)*', '([a-z]+){2,5}', '(foo)?'];
    for (const p of unsafePatterns) {
      const res = validateSafeRegexPattern(p);
      expect(res.valid).toBe(false);
    }
  });

  it('rejects lookarounds, backreferences, adjacent quantifiers, and malformed syntax', () => {
    expect(validateSafeRegexPattern('^(?=.*[A-Z]).+$').valid).toBe(false);
    expect(validateSafeRegexPattern('^(a)\\1$').valid).toBe(false);
    expect(validateSafeRegexPattern('^a++$').valid).toBe(false);
    expect(validateSafeRegexPattern('[unclosed').valid).toBe(false);
  });

  it('rejects patterns exceeding MAX_REGEX_PATTERN_LENGTH and non-strings', () => {
    expect(validateSafeRegexPattern('a'.repeat(MAX_REGEX_PATTERN_LENGTH + 1)).valid).toBe(false);
    expect(validateSafeRegexPattern(123).valid).toBe(false);
    expect(validateSafeRegexPattern(null).valid).toBe(false);
  });
});
