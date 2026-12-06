# M60.5.2 — Supported Password Recovery Audit

- `POST /api/auth/forgotpassword` (`authController.js:941-1044`) requires `EmailService` (Resend) in `NODE_ENV=production` (`EmailService.js:78-93`); if unconfigured, it throws and `$unset`s the reset token.
- `PUT /api/auth/resetpassword/:resettoken` (`authController.js:1053-1119`) requires the emailed token.
- Therefore, application-supported password reset is **not** available without external email delivery.
