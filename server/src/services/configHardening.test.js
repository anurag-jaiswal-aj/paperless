import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

const dockerComposePath = path.join(repoRoot, 'docker-compose.yml');
const envExamplePath = path.join(repoRoot, '.env.example');

describe('Secret & Configuration Hardening', () => {
  const dockerCompose = fs.readFileSync(dockerComposePath, 'utf8');
  const envExample = fs.readFileSync(envExamplePath, 'utf8');

  const predictableDefaults = [
    'paperless_internal_ingress_secret_default',
    'minio_admin',
    'minio_password'
  ];

  it('docker-compose.yml contains no predictable default secrets', () => {
    for (const secret of predictableDefaults) {
      expect(dockerCompose).not.toContain(secret);
    }
  });

  it('.env.example contains no predictable default secrets', () => {
    for (const secret of predictableDefaults) {
      expect(envExample).not.toContain(secret);
    }
  });

  it('docker-compose.yml uses :? required interpolation for PAPERLESS_INGRESS_SECRET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY', () => {
    expect(dockerCompose).toContain(
      '${PAPERLESS_INGRESS_SECRET:?PAPERLESS_INGRESS_SECRET must be set}'
    );
    expect(dockerCompose).toContain('${S3_ACCESS_KEY_ID:?S3_ACCESS_KEY_ID must be set}');
    expect(dockerCompose).toContain('${S3_SECRET_ACCESS_KEY:?S3_SECRET_ACCESS_KEY must be set}');
  });
});
