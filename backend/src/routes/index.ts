import { Router } from 'express';
import { approvalRouter } from './approval.routes';
import { briefRouter } from './brief.routes';
import { healthRouter } from './health.routes';
import { projectRouter } from './project.routes';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/briefs', briefRouter);
apiRouter.use('/projects', projectRouter);
apiRouter.use('/approvals', approvalRouter);
