import { Router } from 'express';
import {
  addChecklistItem,
  addRequirement,
  addTask,
  compareProjectVersions,
  createProject,
  deleteProject,
  getProjectById,
  getProjectVersion,
  listProjects,
  listProjectVersions,
  saveProject,
  updateChecklistItem,
  updateProject,
  updateRequirement,
  updateTask,
} from '../controllers/project.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { aiEndpointRateLimiter } from '../middlewares/rate-limit.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  checklistItemIdParamSchema,
  compareProjectVersionsBodySchema,
  createChecklistItemBodySchema,
  createProjectBodySchema,
  createRequirementBodySchema,
  createTaskBodySchema,
  getProjectVersionQuerySchema,
  listProjectsQuerySchema,
  listProjectVersionsQuerySchema,
  projectIdParamSchema,
  projectVersionParamSchema,
  requirementIdParamSchema,
  saveProjectBodySchema,
  taskIdParamSchema,
  updateChecklistItemBodySchema,
  updateProjectBodySchema,
  updateRequirementBodySchema,
  updateTaskBodySchema,
} from '../schemas/project.schema';

export const projectRouter = Router();

projectRouter.use(requireAuth);

projectRouter.get('/', validateRequest({ query: listProjectsQuerySchema }), listProjects);
projectRouter.post('/', validateRequest({ body: createProjectBodySchema }), createProject);
projectRouter.post('/save', validateRequest({ body: saveProjectBodySchema }), saveProject);

projectRouter.patch(
  '/requirements/:requirementId',
  validateRequest({ params: requirementIdParamSchema, body: updateRequirementBodySchema }),
  updateRequirement
);
projectRouter.patch(
  '/tasks/:taskId',
  validateRequest({ params: taskIdParamSchema, body: updateTaskBodySchema }),
  updateTask
);
projectRouter.patch(
  '/checklist/:itemId',
  validateRequest({ params: checklistItemIdParamSchema, body: updateChecklistItemBodySchema }),
  updateChecklistItem
);

projectRouter.get(
  '/:projectId',
  validateRequest({ params: projectIdParamSchema }),
  getProjectById
);
projectRouter.patch(
  '/:projectId',
  validateRequest({ params: projectIdParamSchema, body: updateProjectBodySchema }),
  updateProject
);
projectRouter.delete(
  '/:projectId',
  validateRequest({ params: projectIdParamSchema }),
  deleteProject
);
projectRouter.get(
  '/:projectId/versions',
  validateRequest({ params: projectIdParamSchema, query: listProjectVersionsQuerySchema }),
  listProjectVersions
);
projectRouter.post(
  '/:projectId/versions/compare',
  aiEndpointRateLimiter,
  validateRequest({ params: projectIdParamSchema, body: compareProjectVersionsBodySchema }),
  compareProjectVersions
);
projectRouter.get(
  '/:projectId/versions/:version',
  validateRequest({ params: projectVersionParamSchema, query: getProjectVersionQuerySchema }),
  getProjectVersion
);
projectRouter.post(
  '/:projectId/requirements',
  validateRequest({ params: projectIdParamSchema, body: createRequirementBodySchema }),
  addRequirement
);
projectRouter.post(
  '/:projectId/tasks',
  validateRequest({ params: projectIdParamSchema, body: createTaskBodySchema }),
  addTask
);
projectRouter.post(
  '/:projectId/checklist',
  validateRequest({ params: projectIdParamSchema, body: createChecklistItemBodySchema }),
  addChecklistItem
);
