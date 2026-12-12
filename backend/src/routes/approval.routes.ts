import { Router } from 'express';
import { getBriefApproval, updateBriefApproval } from '../controllers/approval.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import { updateApprovalBodySchema } from '../schemas/approval.schema';
import { briefIdParamSchema } from '../schemas/brief.schema';

export const approvalRouter = Router();

approvalRouter.use(requireAuth);

approvalRouter.get(
  '/briefs/:briefId',
  validateRequest({ params: briefIdParamSchema }),
  getBriefApproval
);

approvalRouter.patch(
  '/briefs/:briefId',
  validateRequest({ params: briefIdParamSchema, body: updateApprovalBodySchema }),
  updateBriefApproval
);
