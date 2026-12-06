# M61.0 — Frontend UX and Accessibility Audit

## 1. Design Language & Accessibility Strengths
- Cohesive monochrome design language across `Home.jsx` and app pages (`Dashboard.jsx`, `FormBuilder.jsx`, `PublicForm.jsx`, `Responses.jsx`).
- Strong core accessibility: semantic `<fieldset>`/`<legend>`, `aria-invalid`, `aria-describedby`, `role="dialog"` with focus restoration, `prefers-reduced-motion` checks, and `sr-only` required labels.

## 2. Concrete UX & Accessibility Gaps
1. **Dual Navbar & Dead Link (`client/src/components/Navbar.jsx:50-72`):**
   - Landing page renders a fixed `h-[64px]` `Geist` header while app routes render a static `border-b-2` header, causing an abrupt visual shift.
   - `Documentation` in the landing navbar is a non-interactive `<span>` styled like `<Link>` items.
   - No mobile menu/drawer fallback on `<768px` viewports (`hidden md:flex`).
2. **Hash Navigation (`client/src/App.jsx:31-39`):**
   - `ScrollToTop` resets scroll on `pathname`/`search` changes and does not scroll to `#landing-workflow` / `#landing-overview` hashes when navigating from another route.
3. **Landing Cursor & Text Selection (`client/src/pages/Home.jsx:21`):**
   - `md:cursor-none select-none` blocks text selection on the landing page and hides the native cursor even when `prefers-reduced-motion: reduce` is enabled.
4. **Component & Focus Consistency:**
   - `FormBuilder.jsx` and `Responses.jsx` bypass `.input` from `client/src/index.css` with ad-hoc classes; `Responses.jsx:676,691,706` uses `focus:outline-none` without `focus-visible:ring-2`.
   - `Dashboard.jsx:277-288` uses native `<select>` instead of `CustomSelect.jsx`, uses `FiCopy` for both Duplicate and Share (`375-391`), and lacks form-specific `aria-label`s on Share/Delete (`386-398`).
   - `Loader.jsx` lacks `role="status"` and `sr-only` loading text.
   - Auth error banners (`Login.jsx:58`, `Register.jsx:81`, `ForgotPassword.jsx:41`, `ResetPassword.jsx:63`) lack `role="alert"`.
