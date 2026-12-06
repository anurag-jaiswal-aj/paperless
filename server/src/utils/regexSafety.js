export const MAX_REGEX_PATTERN_LENGTH = 256;

/**
 * Validates that a regex pattern belongs to a safe, bounded subset
 * that avoids catastrophic backtracking (ReDoS) without external dependencies.
 *
 * Supported: anchors (^, $), character classes ([...]), escaped chars (\d, \w, \s, etc.),
 * non-repeated groups ((a|b)), and single-atom quantifiers (*, +, ?, {m,n}).
 * Rejected: patterns > 256 chars, lookarounds, backreferences, quantified groups,
 * adjacent quantifiers, and invalid RegExp syntax.
 */
export function validateSafeRegexPattern(pattern) {
  if (typeof pattern !== 'string') {
    return { valid: false, reason: 'Validation pattern must be a string' };
  }
  if (pattern.length === 0) {
    return { valid: true };
  }
  if (pattern.length > MAX_REGEX_PATTERN_LENGTH) {
    return {
      valid: false,
      reason: `Validation pattern cannot exceed ${MAX_REGEX_PATTERN_LENGTH} characters`
    };
  }
  // Reject lookarounds (?=, (?!, (?<=, (?<!)
  if (/\(\?(?:[=!]|<[=!])/.test(pattern)) {
    return {
      valid: false,
      reason: 'Lookaround assertions are not supported in validation patterns'
    };
  }
  // Reject backreferences (\1..\9)
  if (/\\[1-9]/.test(pattern)) {
    return { valid: false, reason: 'Backreferences are not supported in validation patterns' };
  }
  // Reject quantified groups e.g. (a+)+, (a|a)+, (foo){2,}
  if (/\)[*+?{]/.test(pattern)) {
    return { valid: false, reason: 'Quantified groups are not supported in validation patterns' };
  }
  // Reject adjacent quantifiers e.g. a++, a*+, a{1,2}+
  if (/[*+?}]\s*[*+?{]/.test(pattern)) {
    return {
      valid: false,
      reason: 'Adjacent quantifiers are not supported in validation patterns'
    };
  }
  try {
    new RegExp(pattern);
  } catch {
    return { valid: false, reason: 'Validation pattern is not a valid regular expression' };
  }
  return { valid: true };
}
