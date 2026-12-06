import fs from 'node:fs/promises';
import crypto from 'node:crypto';

/**
 * Computes deterministic SHA-256 hex digest of exact migration file bytes.
 */
export async function computeFileChecksum(filePath) {
  const bytes = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(bytes).digest('hex');
}
