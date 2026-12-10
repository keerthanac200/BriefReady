import { Router } from 'express';
import {
  analyzeBrief,
  createBrief,
  getBriefById,
  listBriefs,
  updateBrief,
} from '../controllers/brief.controller';
import { optionalAuth, requireAuth } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  analyzeBriefBodySchema,
  briefIdParamSchema,
  createBriefBodySchema,
  listBriefsQuerySchema,
  updateBriefBodySchema,
} from '../schemas/brief.schema';

export const briefRouter = Router();

briefRouter.post(
  '/analyze',
  optionalAuth,
  validateRequest({ body: analyzeBriefBodySchema }),
  analyzeBrief
);
briefRouter.get('/', requireAuth, validateRequest({ query: listBriefsQuerySchema }), listBriefs);
briefRouter.get('/:briefId', requireAuth, validateRequest({ params: briefIdParamSchema }), getBriefById);
briefRouter.post('/', requireAuth, validateRequest({ body: createBriefBodySchema }), createBrief);
briefRouter.patch(
  '/:briefId',
  requireAuth,
  validateRequest({ params: briefIdParamSchema, body: updateBriefBodySchema }),
  updateBrief
);
