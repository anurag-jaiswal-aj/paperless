import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../store/authSlice';
import { toggleTheme } from '../store/themeSlice';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import api from '../utils/api';
import { FiSun, FiMoon, FiLogOut, FiMenu, FiX } from 'react-icons/fi';
import { MdArrowForward } from 'react-icons/md';

const Navbar = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const { isAuthenticated, user } = useSelector((state) => state.auth);
  const { theme } = useSelector((state) => state.theme);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    api.invalidateAuthSession?.();
    api.broadcastAuthLogout?.();
    try {
      await api.post('/api/auth/logout');
    } catch (err) {
      console.error('Logout error:', err.response?.data?.message || err.message);
    } finally {
      api.invalidateAuthSession?.();
      api.broadcastAuthLogout?.();
      dispatch(logout());
      setIsLoggingOut(false);
    }
  };

  const handleThemeToggle = () => {
    dispatch(toggleTheme());
  };

  const isLandingPage = location.pathname === '/';

  if (isLandingPage) {
    return (
      <header className="fixed top-0 left-0 right-0 z-50 bg-[#ffffff]/90 dark:bg-[#0a0a0a]/90 backdrop-blur-md border-b border-stitch-outline-variant font-['Geist',sans-serif] text-[15px] leading-[24px] tracking-[-0.005em] text-stitch-on-surface">
        <div className="h-[64px] max-w-[1200px] mx-auto px-4 sm:px-[32px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-[40px] shrink-0">
            <Link className="flex items-center gap-[8px] shrink-0" data-path="product" to="/">
              <span className="font-['Geist',sans-serif] text-[20px] leading-[28px] tracking-[-0.015em] font-medium text-stitch-primary">
                Paperless
              </span>
            </Link>
            <nav className="hidden md:flex items-center gap-[24px]">
              <Link
                className="transition-colors text-stitch-primary font-medium"
                to="/#landing-workflow"
              >
                Product
              </Link>
              <Link
                className="font-['Geist',sans-serif] text-[13px] leading-[20px] text-stitch-on-surface-variant hover:text-stitch-primary transition-colors"
                to="/#landing-overview"
              >
                Workflow
              </Link>
              <Link
                className="font-['Geist',sans-serif] text-[13px] leading-[20px] text-stitch-on-surface-variant hover:text-stitch-primary transition-colors"
                to="/#landing-creation"
              >
                Intelligence
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-2 sm:gap-[16px] shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-full hover:bg-stitch-surface-container transition text-stitch-on-surface-variant"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <FiX size={20} /> : <FiMenu size={20} />}
            </button>
            <button
              onClick={handleThemeToggle}
              className="p-2 rounded-full hover:bg-stitch-surface-container transition text-stitch-on-surface-variant"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <FiMoon size={20} /> : <FiSun size={20} />}
            </button>
            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className="font-['Geist',sans-serif] text-[13px] leading-[20px] text-stitch-on-surface-variant hover:text-stitch-primary transition-colors whitespace-nowrap shrink-0"
                >
                  Dashboard
                </Link>
                <button
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="inline-flex items-center gap-[6px] font-['Geist',sans-serif] text-[13px] leading-[20px] text-stitch-on-surface-variant hover:text-stitch-primary transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <FiLogOut size={16} />
                  <span>{isLoggingOut ? 'Logging out...' : 'Logout'}</span>
                </button>
                <div className="w-8 h-8 rounded-full bg-stitch-primary flex items-center justify-center shrink-0">
                  <span className="text-stitch-on-primary font-['Geist',sans-serif] text-[13px] leading-[20px] font-medium">
                    {user?.name?.charAt(0)?.toUpperCase()}
                  </span>
                </div>
              </>
            ) : (
              <>
                <Link
                  className="font-['Geist',sans-serif] text-[13px] leading-[20px] text-stitch-on-surface-variant hover:text-stitch-primary transition-colors px-[4px] py-[4px] whitespace-nowrap shrink-0"
                  to="/login"
                >
                  Sign in
                </Link>
                <Link
                  className="inline-flex items-center gap-[4px] bg-stitch-primary text-stitch-on-primary px-3 sm:px-[16px] py-[4px] rounded font-['Geist',sans-serif] text-[13px] leading-[20px] font-medium hover:bg-neutral-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  to="/register"
                >
                  <span>Get Started</span>
                  <MdArrowForward className="text-[16px]" />
                </Link>
              </>
            )}
          </div>
        </div>
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-stitch-outline-variant/20 bg-stitch-surface px-[32px] py-3 flex flex-col gap-3"
          >
            <Link
              className="text-sm font-medium text-stitch-primary"
              to="/#landing-workflow"
              onClick={() => setMobileMenuOpen(false)}
            >
              Product
            </Link>
            <Link
              className="text-sm text-stitch-on-surface-variant hover:text-stitch-primary"
              to="/#landing-overview"
              onClick={() => setMobileMenuOpen(false)}
            >
              Workflow
            </Link>
            <Link
              className="text-sm text-stitch-on-surface-variant hover:text-stitch-primary"
              to="/#landing-creation"
              onClick={() => setMobileMenuOpen(false)}
            >
              Intelligence
            </Link>
          </nav>
        )}
      </header>
    );
  }

  // Original app navbar for other pages
  return (
    <nav className="bg-surface-navbar border-b-2 border-black dark:border-border-default py-4 theme-transition shrink-0">
      <div className="container mx-auto px-4 flex justify-between items-center gap-2 sm:gap-4">
        <Link to="/" className="text-2xl font-bold hover:opacity-70 transition shrink-0">
          Paperless
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-full hover:bg-surface-hover transition shrink-0"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <FiX size={20} /> : <FiMenu size={20} />}
          </button>
          <button
            onClick={handleThemeToggle}
            className="p-2 rounded-full hover:bg-surface-hover transition shrink-0"
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <FiMoon size={20} /> : <FiSun size={20} />}
          </button>

          {isAuthenticated ? (
            <>
              <WorkspaceSwitcher />
              <Link
                to="/dashboard"
                className="hidden md:inline hover:opacity-70 transition font-medium whitespace-nowrap shrink-0 text-sm sm:text-base"
              >
                Dashboard
              </Link>
              <Link
                to="/settings"
                className="hidden md:inline hover:opacity-70 transition font-medium whitespace-nowrap shrink-0 text-sm sm:text-base"
              >
                Settings
              </Link>
              <span className="hidden md:inline text-sm opacity-70 max-w-[140px] truncate">
                {user?.name}
              </span>
              <button
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-label="Logout"
                className="btn btn-secondary disabled:opacity-50 whitespace-nowrap shrink-0 px-2 sm:px-4"
              >
                <FiLogOut />
                <span className="hidden sm:inline">
                  {isLoggingOut ? 'Logging out...' : 'Logout'}
                </span>
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="hover:opacity-70 transition font-medium whitespace-nowrap shrink-0"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="btn btn-primary whitespace-nowrap shrink-0 px-3 sm:px-4"
              >
                Sign Up
              </Link>
            </>
          )}
        </div>
      </div>
      {mobileMenuOpen && isAuthenticated && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-black/10 dark:border-border-default px-4 py-3 flex flex-col gap-3"
        >
          <Link
            to="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="hover:opacity-70 transition font-medium"
          >
            Dashboard
          </Link>
          <Link
            to="/settings"
            onClick={() => setMobileMenuOpen(false)}
            className="hover:opacity-70 transition font-medium"
          >
            Settings
          </Link>
          <span className="text-sm opacity-70 truncate">{user?.name}</span>
        </nav>
      )}
    </nav>
  );
};

export default Navbar;
