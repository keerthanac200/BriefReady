import type { NextFunction, Request, Response } from 'express';
import { createUserSupabaseClient, getSupabaseAuthClient } from '../config/supabase';
import { AppError } from '../utils/app-error';

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token?.trim()) {
    return null;
  }
  return token.trim();
}

async function attachVerifiedUser(req: Request, token: string): Promise<void> {
  const authClient = getSupabaseAuthClient();
  const { data, error } = await authClient.auth.getUser(token);

  if (error || !data.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
  }

  req.user = {
    id: data.user.id,
    email: data.user.email,
    role: data.user.role,
  };
  req.accessToken = token;
  req.supabase = createUserSupabaseClient(token);
}

/**
 * Enforces a valid Supabase JWT and attaches a user-scoped RLS Supabase client to req.supabase.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Missing or malformed Authorization Bearer token'));
    return;
  }

  await attachVerifiedUser(req, token);
  next();
}

/**
 * Verifies a Supabase JWT if supplied, otherwise continues unauthenticated.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    next();
    return;
  }

  const token = extractBearerToken(authHeader);
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Malformed Authorization Bearer header'));
    return;
  }

  await attachVerifiedUser(req, token);
  next();
}

export function getAuthContext(req: Request) {
  if (!req.supabase || !req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication context is missing');
  }
  return {
    supabase: req.supabase,
    userId: req.user.id,
  };
}
