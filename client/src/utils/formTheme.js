export const DEFAULT_FORM_THEME = {
  accentColor: '',
  backgroundColor: '',
  headerText: '',
  logoUrl: ''
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value) {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function isValidHttpsLogoUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getContrastTextColor(hexColor) {
  if (!isValidHexColor(hexColor)) return '#ffffff';
  const hex = hexColor.trim().slice(1);
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.45 ? '#111827' : '#ffffff';
}

export function sanitizeFormTheme(rawTheme) {
  if (!rawTheme || typeof rawTheme !== 'object') {
    return { ...DEFAULT_FORM_THEME };
  }
  return {
    accentColor: isValidHexColor(rawTheme.accentColor) ? rawTheme.accentColor.trim() : '',
    backgroundColor: isValidHexColor(rawTheme.backgroundColor)
      ? rawTheme.backgroundColor.trim()
      : '',
    headerText:
      typeof rawTheme.headerText === 'string' ? rawTheme.headerText.trim().slice(0, 200) : '',
    logoUrl: isValidHttpsLogoUrl(rawTheme.logoUrl) ? rawTheme.logoUrl.trim() : ''
  };
}

export function getPublicFormThemeStyle(rawTheme) {
  const safe = sanitizeFormTheme(rawTheme);
  const style = {};
  if (safe.accentColor) {
    style['--form-accent'] = safe.accentColor;
    style['--form-on-accent'] = getContrastTextColor(safe.accentColor);
  }
  if (safe.backgroundColor) {
    style['--form-bg'] = safe.backgroundColor;
  }
  return { safeTheme: safe, themeStyle: style };
}
