import { Router } from 'express';
import {
  analyzeBrief,
  createBrief,
  getBriefById,
  getBriefVersion,
  listBriefs,
  listBriefVersions,
  updateBrief,
} from '../controllers/brief.controller';
import { optionalAuth, requireAuth } from '../middlewares/auth.middleware';
import { aiEndpointRateLimiter } from '../middlewares/rate-limit.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  analyzeBriefBodySchema,
  briefIdParamSchema,
  briefVersionParamSchema,
  createBriefBodySchema,
  listBriefsQuerySchema,
  listBriefVersionsQuerySchema,
  updateBriefBodySchema,
} from '../schemas/brief.schema';

export const briefRouter = Router();

briefRouter.post(
  '/analyze',
  optionalAuth,
  aiEndpointRateLimiter,
  validateRequest({ body: analyzeBriefBodySchema }),
  analyzeBrief
);
briefRouter.get('/', requireAuth, validateRequest({ query: listBriefsQuerySchema }), listBriefs);
briefRouter.get(
  '/:briefId',
  requireAuth,
  validateRequest({ params: briefIdParamSchema }),
  getBriefById
);
briefRouter.get(
  '/:briefId/versions',
  requireAuth,
  validateRequest({ params: briefIdParamSchema, query: listBriefVersionsQuerySchema }),
  listBriefVersions
);
briefRouter.get(
  '/:briefId/versions/:version',
  requireAuth,
  validateRequest({ params: briefVersionParamSchema }),
  getBriefVersion
);
briefRouter.post('/', requireAuth, validateRequest({ body: createBriefBodySchema }), createBrief);
briefRouter.patch(
  '/:briefId',
  requireAuth,
  validateRequest({ params: briefIdParamSchema, body: updateBriefBodySchema }),
  updateBrief
);
