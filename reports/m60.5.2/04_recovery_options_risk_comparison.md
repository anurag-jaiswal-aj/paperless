# M60.5.2 — Recovery Options Risk Comparison

| Option | Implementation | Side Effects / Blockers | Verdict |
| :--- | :--- | :--- | :--- |
| 1. App password reset | `forgotPassword` + `resetPassword` | Requires Resend email delivery in `production`; unconfigured Resend aborts and clears token. | **RULED OUT** |
| 2. Admin password reset | None | No admin reset route exists. | **RULED OUT** |
| 3. Staging recovery utility | None | No recovery script exists in `server/scripts/`. | **RULED OUT** |
| 4. Targeted deletion & recreation | Delete `_id: 6b102765104fe7f1d2d452d0` in `paperless_staging.users`, then re-run Gate 3 using `Set-Cookie` `token` -> `Authorization: Bearer` | Reversible, scoped to 1 synthetic user, zero external email/provider calls. | **RECOMMENDED** |
