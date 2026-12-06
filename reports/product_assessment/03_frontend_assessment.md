# 03 — Frontend Assessment (`client/src/`)

**Test Baseline:** `11/11` test files, `128` tests passed.

1. **Native Dialogs:** 23+ `alert()`/`confirm()` calls across `Dashboard.jsx`, `FormBuilder.jsx`, and `Responses.jsx`.
2. **Monolithic Components:** `FormBuilder.jsx` (1,471 LOC), `Responses.jsx` (701 LOC).
3. **Debug Logging:** `CustomSelect.jsx:71-72` logs `[CustomSelect DEBUG]` on every selection.
4. **Accessibility:** `PublicForm.jsx:401` lacks `htmlFor`/`id` binding; `rating` buttons (`lines 293-306`) lack `aria-pressed`/`aria-label`; `Home.jsx:9` sets `select-none` + `md:cursor-none`.
5. **Gaps:** No 404 route (`App.jsx`), `Navbar.jsx:52` `Documentation` is a `<span>`, no inline file preview in `Responses.jsx`, `file` vs `file_upload` mismatch (`Responses.jsx:58-59`).
