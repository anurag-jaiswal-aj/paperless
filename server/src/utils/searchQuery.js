/**
 * Shared Keyword Search Utility for Paperless Responses (M11)
 *
 * Enforces:
 * - String-only contract: non-string values (arrays, objects, numbers, booleans) fail closed with error.
 * - Missing, null, or empty/whitespace-only strings return { filter: null } (unfiltered).
 * - Trims leading/trailing whitespace.
 * - Enforces MAX_SEARCH_LENGTH (200 chars).
 * - Escapes all RegExp metacharacters so input is treated as a literal substring.
 * - Queries 'answers.value' with case-insensitive $regex, which in MongoDB matches
 *   string answers and string-array answers while naturally ignoring file objects and numbers.
 */

export const MAX_SEARCH_LENGTH = 200;

export const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const parseSearchParam = (search) => {
  if (search === undefined || search === null) {
    return { searchTerm: null };
  }
  if (typeof search !== 'string') {
    return { error: 'Invalid search parameter: must be a string' };
  }
  if (search.includes('\0')) {
    return { error: 'Invalid search parameter: null bytes are not allowed' };
  }
  const trimmed = search.trim();
  if (trimmed === '') {
    return { searchTerm: null };
  }
  if (trimmed.length > MAX_SEARCH_LENGTH) {
    return { error: `search parameter cannot exceed ${MAX_SEARCH_LENGTH} characters` };
  }
  return { searchTerm: trimmed };
};

export const buildSearchFilter = (search) => {
  const { searchTerm, error } = parseSearchParam(search);
  if (error) {
    return { error };
  }
  if (!searchTerm) {
    return { filter: null };
  }
  const escaped = escapeRegex(searchTerm);
  return {
    filter: {
      'answers.value': {
        $regex: escaped,
        $options: 'i'
      }
    }
  };
};
