export const MAX_REGEX_PATTERN_LENGTH = 256;

/**
 * Validates that a regex pattern belongs to a safe, bounded subset
 * that avoids catastrophic backtracking (ReDoS) without external dependencies.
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
  if (/\(\?(?:[=!]|<[=!])/.test(pattern)) {
    return {
      valid: false,
      reason: 'Lookaround assertions are not supported in validation patterns'
    };
  }
  if (/\\[1-9]/.test(pattern)) {
    return { valid: false, reason: 'Backreferences are not supported in validation patterns' };
  }
  if (/\)[*+?{]/.test(pattern)) {
    return { valid: false, reason: 'Quantified groups are not supported in validation patterns' };
  }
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
