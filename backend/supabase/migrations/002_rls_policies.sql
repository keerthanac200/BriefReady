-- BriefReady Row-Level Security (RLS) Policies
-- Run after 001_initial_schema.sql.

-- Helper function to verify the authenticated user owns the parent project.
CREATE OR REPLACE FUNCTION public.is_project_owner(target_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = target_project_id
      AND p.owner_id = auth.uid()
  );
$$;

-- Enable RLS on all application tables
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_logs ENABLE ROW LEVEL SECURITY;

-- 1. Projects policies
DROP POLICY IF EXISTS "projects_select_own" ON public.projects;
CREATE POLICY "projects_select_own" ON public.projects
  FOR SELECT USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "projects_insert_own" ON public.projects;
CREATE POLICY "projects_insert_own" ON public.projects
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "projects_update_own" ON public.projects;
CREATE POLICY "projects_update_own" ON public.projects
  FOR UPDATE USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "projects_delete_own" ON public.projects;
CREATE POLICY "projects_delete_own" ON public.projects
  FOR DELETE USING (auth.uid() = owner_id);

-- 2. Briefs policies
DROP POLICY IF EXISTS "briefs_select_own" ON public.briefs;
CREATE POLICY "briefs_select_own" ON public.briefs
  FOR SELECT USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "briefs_insert_own" ON public.briefs;
CREATE POLICY "briefs_insert_own" ON public.briefs
  FOR INSERT WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "briefs_update_own" ON public.briefs;
CREATE POLICY "briefs_update_own" ON public.briefs
  FOR UPDATE USING (auth.uid() = owner_id AND public.is_project_owner(project_id))
  WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "briefs_delete_own" ON public.briefs;
CREATE POLICY "briefs_delete_own" ON public.briefs
  FOR DELETE USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

-- 3. Requirements policies
DROP POLICY IF EXISTS "requirements_select_own" ON public.requirements;
CREATE POLICY "requirements_select_own" ON public.requirements
  FOR SELECT USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "requirements_insert_own" ON public.requirements;
CREATE POLICY "requirements_insert_own" ON public.requirements
  FOR INSERT WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "requirements_update_own" ON public.requirements;
CREATE POLICY "requirements_update_own" ON public.requirements
  FOR UPDATE USING (auth.uid() = owner_id AND public.is_project_owner(project_id))
  WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "requirements_delete_own" ON public.requirements;
CREATE POLICY "requirements_delete_own" ON public.requirements
  FOR DELETE USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

-- 4. Tasks / deliverables policies
DROP POLICY IF EXISTS "tasks_select_own" ON public.tasks;
CREATE POLICY "tasks_select_own" ON public.tasks
  FOR SELECT USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "tasks_insert_own" ON public.tasks;
CREATE POLICY "tasks_insert_own" ON public.tasks
  FOR INSERT WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "tasks_update_own" ON public.tasks;
CREATE POLICY "tasks_update_own" ON public.tasks
  FOR UPDATE USING (auth.uid() = owner_id AND public.is_project_owner(project_id))
  WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "tasks_delete_own" ON public.tasks;
CREATE POLICY "tasks_delete_own" ON public.tasks
  FOR DELETE USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

-- 5. Checklist items policies
DROP POLICY IF EXISTS "checklist_select_own" ON public.checklist_items;
CREATE POLICY "checklist_select_own" ON public.checklist_items
  FOR SELECT USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "checklist_insert_own" ON public.checklist_items;
CREATE POLICY "checklist_insert_own" ON public.checklist_items
  FOR INSERT WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "checklist_update_own" ON public.checklist_items;
CREATE POLICY "checklist_update_own" ON public.checklist_items
  FOR UPDATE USING (auth.uid() = owner_id AND public.is_project_owner(project_id))
  WITH CHECK (auth.uid() = owner_id AND public.is_project_owner(project_id));

DROP POLICY IF EXISTS "checklist_delete_own" ON public.checklist_items;
CREATE POLICY "checklist_delete_own" ON public.checklist_items
  FOR DELETE USING (auth.uid() = owner_id AND public.is_project_owner(project_id));

-- 6. Approval logs policies (append-only audit history)
DROP POLICY IF EXISTS "approval_logs_select_own" ON public.approval_logs;
CREATE POLICY "approval_logs_select_own" ON public.approval_logs
  FOR SELECT USING (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "approval_logs_insert_own" ON public.approval_logs;
CREATE POLICY "approval_logs_insert_own" ON public.approval_logs
  FOR INSERT WITH CHECK (
    auth.uid() = reviewer_id
    AND public.is_project_owner(project_id)
  );
