import { createHash } from 'node:crypto';

/**
 * Computes a deterministic SHA-256 hash over normalized text parts for deduplication.
 */
export function computeRequestHash(parts: Array<string | undefined | null>): string {
  const normalized = parts
    .map((part) => (part ?? '').trim().replace(/\s+/g, ' ').toLowerCase())
    .join('\u241f');
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Escapes LIKE/ILIKE wildcard characters (%, _, \) in user-supplied search strings.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
