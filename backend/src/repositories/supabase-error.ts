import type { PostgrestError } from '@supabase/supabase-js';
import { AppError } from '../utils/app-error';

/**
 * Maps Supabase PostgREST / PostgreSQL errors into consistent operational AppErrors.
 */
export function mapSupabaseError(error: PostgrestError, resourceName = 'Resource'): AppError {
  if (error.code === 'PGRST116') {
    return new AppError(404, 'RESOURCE_NOT_FOUND', `${resourceName} not found`);
  }
  if (error.code === '23503') {
    return new AppError(400, 'INVALID_REFERENCE', `${resourceName} references a missing parent record`);
  }
  if (error.code === '23505') {
    return new AppError(409, 'DUPLICATE_RESOURCE', `${resourceName} already exists`);
  }
  if (error.code === '42501') {
    return new AppError(403, 'FORBIDDEN', `You do not have permission to access this ${resourceName.toLowerCase()}`);
  }
  if (error.code === '23514') {
    return new AppError(400, 'CONSTRAINT_VIOLATION', error.message);
  }

  return new AppError(500, 'DATABASE_ERROR', `Database operation failed for ${resourceName}`, {
    pgCode: error.code,
  });
}

export function unwrapSingle<T>(
  data: T | null,
  error: PostgrestError | null,
  resourceName: string
): T {
  if (error) {
    throw mapSupabaseError(error, resourceName);
  }
  if (!data) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', `${resourceName} not found`);
  }
  return data;
}
