import { AppError } from '../utils/app-error';

const PG_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const REQUIRED_RPC_MIGRATION = '007_idempotency_hardening.sql';

export interface SaveProjectRpcResult {
  projectId: string;
  briefId: string;
  deduplicated: boolean;
}

export interface UpdateBriefRpcResult {
  briefId: string;
  version: number;
}

/**
 * Builds an explicit fail-closed compatibility error when PostgREST reports PGRST202
 * (missing function or incompatible Migration 007 parameter signature).
 */
export function createRpcSchemaIncompatibleError(rpcName: string): AppError {
  return new AppError(
    503,
    'DATABASE_SCHEMA_INCOMPATIBLE',
    `Database RPC public.${rpcName} (Migration 007 signature) is unavailable or out of date (PGRST202). Apply pending database migrations in order (Migration 006 followed by Migration 007) before running this backend release.`,
    {
      pgCode: 'PGRST202',
      rpcName,
      requiredMigration: REQUIRED_RPC_MIGRATION,
    }
  );
}

/**
 * Builds an explicit error when production executes without Supabase RPC capability.
 */
export function createMissingRpcCapabilityError(operation: string): AppError {
  return new AppError(
    503,
    'DATABASE_SCHEMA_INCOMPATIBLE',
    `Supabase RPC capability is required for ${operation} in production.`,
    {
      operation,
      requiredMigration: REQUIRED_RPC_MIGRATION,
    }
  );
}

function assertRpcObjectRecord(rpcData: unknown, rpcName: string): Record<string, unknown> {
  if (!rpcData || typeof rpcData !== 'object' || Array.isArray(rpcData)) {
    throw new AppError(
      500,
      'INVALID_RPC_RESPONSE',
      `Database RPC public.${rpcName} returned an unexpected or empty response`,
      { rpcName }
    );
  }
  return rpcData as Record<string, unknown>;
}

/**
 * Validates the exact JSONB contract returned by `public.save_project_with_brief(...)`.
 */
export function parseSaveProjectRpcResult(rpcData: unknown): SaveProjectRpcResult {
  const record = assertRpcObjectRecord(rpcData, 'save_project_with_brief');
  const projectId = record.projectId;
  const briefId = record.briefId;
  const deduplicated = record.deduplicated;

  const hasValidProjectId = typeof projectId === 'string' && PG_UUID_REGEX.test(projectId);
  const hasValidBriefId = typeof briefId === 'string' && PG_UUID_REGEX.test(briefId);
  const hasValidDeduplicated = typeof deduplicated === 'boolean';

  if (!hasValidProjectId || !hasValidBriefId || !hasValidDeduplicated) {
    throw new AppError(
      500,
      'INVALID_RPC_RESPONSE',
      'Database RPC public.save_project_with_brief returned an incomplete or malformed payload',
      {
        rpcName: 'save_project_with_brief',
        hasValidProjectId,
        hasValidBriefId,
        hasValidDeduplicated,
      }
    );
  }

  return {
    projectId: projectId as string,
    briefId: briefId as string,
    deduplicated: deduplicated as boolean,
  };
}

/**
 * Validates the exact JSONB contract returned by `public.update_brief_versioned(...)`.
 */
export function parseUpdateBriefRpcResult(
  rpcData: unknown,
  expectedBriefId: string
): UpdateBriefRpcResult {
  const record = assertRpcObjectRecord(rpcData, 'update_brief_versioned');
  const briefId = record.briefId;
  const version = record.version;

  const hasValidBriefId =
    typeof briefId === 'string' && PG_UUID_REGEX.test(briefId) && briefId === expectedBriefId;
  const hasValidVersion = typeof version === 'number' && Number.isInteger(version) && version >= 1;

  if (!hasValidBriefId || !hasValidVersion) {
    throw new AppError(
      500,
      'INVALID_RPC_RESPONSE',
      'Database RPC public.update_brief_versioned returned an incomplete or malformed payload',
      {
        rpcName: 'update_brief_versioned',
        expectedBriefId,
        hasValidBriefId,
        hasValidVersion,
      }
    );
  }

  return {
    briefId: briefId as string,
    version: version as number,
  };
}
