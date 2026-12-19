import { Router } from 'express';
import { approvalRouter } from './approval.routes';
import { briefRouter } from './brief.routes';
import { chatRouter } from './chat.routes';
import { healthRouter } from './health.routes';
import { projectRouter } from './project.routes';
import { voiceRouter } from './voice.routes';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/briefs', briefRouter);
apiRouter.use('/projects', projectRouter);
apiRouter.use('/approvals', approvalRouter);
apiRouter.use('/chat', chatRouter);
apiRouter.use('/voice', voiceRouter);
