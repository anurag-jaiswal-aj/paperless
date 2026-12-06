import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'server',
          include: ['server/**/*.test.js'],
          exclude: [
            '**/node_modules/**',
            'server/src/controllers/minioIntegration.test.js',
            'server/src/services/S3StorageProviderMinioConformance.test.js',
            'server/src/controllers/storageLifecycleMinioE2E.test.js',
            'server/src/testUtils/minioTestHelper.test.js'
          ],
          environment: 'node',
          globals: true,
          fileParallelism: false,
          hookTimeout: 30000,
          testTimeout: 30000
        }
      },
      {
        test: {
          name: 'server-minio',
          include: [
            'server/src/controllers/minioIntegration.test.js',
            'server/src/services/S3StorageProviderMinioConformance.test.js',
            'server/src/controllers/storageLifecycleMinioE2E.test.js',
            'server/src/testUtils/minioTestHelper.test.js'
          ],
          environment: 'node',
          globals: true,
          hookTimeout: 45000,
          testTimeout: 30000
        }
      },
      './client/vitest.config.js'
    ]
  }
});
