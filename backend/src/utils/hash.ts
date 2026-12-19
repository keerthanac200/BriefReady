import { createHash } from 'node:crypto';
import { AppError } from './app-error';

/**
 * Current canonical request-hash version persisted alongside version-1 brief provenance.
 */
export const CANONICAL_HASH_VERSION = 1 as const;

export const SUPPORTED_CANONICAL_HASH_VERSIONS = [CANONICAL_HASH_VERSION] as const;

export type CanonicalHashVersion = (typeof SUPPORTED_CANONICAL_HASH_VERSIONS)[number];

export interface CanonicalRequestHashResult {
  hash: string;
  version: CanonicalHashVersion;
}

/**
 * Canonicalization Version 1 Contract:
 * 1. Coerce undefined/null parts to empty string.
 * 2. Normalize each part to Unicode NFC so composed/decomposed forms match deterministically.
 * 3. Collapse runs of explicit Unicode whitespace codepoints (ASCII C0/space, NEL U+0085,
 *    NBSP U+00A0, Ogham space U+1680, Unicode spaces U+2000..U+200A, line/paragraph separators
 *    U+2028/U+2029, narrow NBSP U+202F, medium math space U+205F, ideographic space U+3000,
 *    BOM/ZWNBSP U+FEFF) to a single ASCII space (U+0020).
 * 4. Trim leading and trailing spaces from each normalized part.
 * 5. Apply deterministic JS String.prototype.toLowerCase() folding.
 * 6. Join parts using U+241F (SYMBOL FOR UNIT SEPARATOR) without shifting part boundaries.
 * 7. Hash the resulting UTF-8 byte sequence using SHA-256 and output 64 lowercase hex characters.
 */
const CANONICAL_V1_WHITESPACE_REGEX =
  /[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+/g;
const CANONICAL_PART_SEPARATOR = '\u241f';

export function isSupportedCanonicalHashVersion(version: unknown): version is CanonicalHashVersion {
  return (
    typeof version === 'number' &&
    Number.isInteger(version) &&
    (SUPPORTED_CANONICAL_HASH_VERSIONS as readonly number[]).includes(version)
  );
}

export function assertSupportedCanonicalHashVersion(
  version: unknown
): asserts version is CanonicalHashVersion {
  if (!isSupportedCanonicalHashVersion(version)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Unsupported canonical hash version: ${String(version)}`
    );
  }
}

export function canonicalizeTextPart(
  value: string | undefined | null,
  version: number = CANONICAL_HASH_VERSION
): string {
  assertSupportedCanonicalHashVersion(version);
  return (value ?? '')
    .normalize('NFC')
    .replace(CANONICAL_V1_WHITESPACE_REGEX, ' ')
    .replace(/^ +| +$/g, '')
    .toLowerCase();
}

export function canonicalizeRequestParts(
  parts: Array<string | undefined | null>,
  version: number = CANONICAL_HASH_VERSION
): string {
  assertSupportedCanonicalHashVersion(version);
  return parts
    .map((part) => canonicalizeTextPart(part, version))
    .join(CANONICAL_PART_SEPARATOR);
}

export function computeCanonicalRequestHash(
  parts: Array<string | undefined | null>,
  version: number = CANONICAL_HASH_VERSION
): CanonicalRequestHashResult {
  assertSupportedCanonicalHashVersion(version);
  const canonicalPayload = canonicalizeRequestParts(parts, version);
  const hash = createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
  return {
    hash,
    version,
  };
}

/**
 * Computes the deterministic canonical SHA-256 hash using the current canonicalization version.
 */
export function computeRequestHash(parts: Array<string | undefined | null>): string {
  return computeCanonicalRequestHash(parts, CANONICAL_HASH_VERSION).hash;
}

/**
 * Escapes LIKE/ILIKE wildcard characters (%, _, \) in user-supplied search strings.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
