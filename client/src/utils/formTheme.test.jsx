import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { getPublicFormThemeStyle, isValidHexColor, isValidHttpsLogoUrl } from './formTheme';
import { loadUserFromStorage } from '../store/authSlice';
import Loader from '../components/Loader';

describe('M61.1 Frontend Theme & Hardening', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('validates hex colors and https URLs strictly', () => {
    expect(isValidHexColor('#112233')).toBe(true);
    expect(isValidHexColor('#123')).toBe(false);
    expect(isValidHexColor('red; color: blue')).toBe(false);

    expect(isValidHttpsLogoUrl('https://example.com/logo.png')).toBe(true);
    expect(isValidHttpsLogoUrl('http://example.com/logo.png')).toBe(false);
    expect(isValidHttpsLogoUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpsLogoUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
  });

  it('sanitizes malformed theme values in getPublicFormThemeStyle', () => {
    const { safeTheme, themeStyle } = getPublicFormThemeStyle({
      accentColor: 'red; background: url(evil)',
      backgroundColor: '#f9fafb',
      headerText: '<script>alert(1)</script>',
      logoUrl: 'javascript:alert(1)'
    });

    expect(safeTheme.accentColor).toBe('');
    expect(safeTheme.backgroundColor).toBe('#f9fafb');
    expect(safeTheme.logoUrl).toBe('');
    expect(themeStyle['--form-accent']).toBeUndefined();
    expect(themeStyle['--form-bg']).toBe('#f9fafb');
  });

  it('loadUserFromStorage recovers safely from corrupted JSON', () => {
    localStorage.setItem('user', '{broken-json');
    expect(loadUserFromStorage()).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();

    localStorage.setItem('user', JSON.stringify({ id: '1', name: 'Test' }));
    expect(loadUserFromStorage()).toEqual({ id: '1', name: 'Test' });
  });

  it('Loader renders accessible status semantics', () => {
    render(<Loader />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText('Loading...')).toBeTruthy();
  });
});
