import type { SupabaseClient } from '@supabase/supabase-js';
import 'express';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role?: string;
}

declare global {
  namespace Express {
    interface Request {
      validated?: {
        body?: unknown;
        params?: unknown;
        query?: unknown;
      };
      user?: AuthenticatedUser;
      accessToken?: string;
      supabase?: SupabaseClient;
    }
  }
}

export {};
