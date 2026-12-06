# M27 Secret & Configuration Hardening

- **`.env.example`:** Replaced `PAPERLESS_INGRESS_SECRET=paperless_internal_ingress_secret_default`, `S3_ACCESS_KEY_ID=minio_admin`, and `S3_SECRET_ACCESS_KEY=minio_password` with empty placeholders and generation instructions (`openssl rand -hex 32`).
- **`docker-compose.yml`:** Replaced all `:-paperless_internal_ingress_secret_default`, `:-minio_admin`, and `:-minio_password` fallbacks with `:?` required-variable interpolation.
- **`server/src/services/configHardening.test.js`:** 3 static configuration tests verifying no predictable default secrets remain and `:?` required interpolation is enforced.
