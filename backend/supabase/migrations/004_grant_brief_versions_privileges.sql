-- Repo sync migration: records a table privilege grant already applied manually to the live Supabase database.
-- Do not modify existing migrations 001-003 or alter RLS policies.

GRANT SELECT, INSERT ON public.brief_versions TO authenticated;
