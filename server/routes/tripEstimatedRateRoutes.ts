// server/routes/tripEstimatedRateRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { tripAccessMiddleware } from '../middleware/tripAccessMiddleware';
import { EstimatedRateRepository } from '../repositories/estimatedRateRepository';
import { knownErrorStatus } from '../utils/httpErrors';

export const tripEstimatedRateRouter = Router();
const repo = new EstimatedRateRepository();

function sendError(res: Response, error: unknown, fallback: string) {
  const status = knownErrorStatus(error);
  if (status !== null) return res.status(status).json({ error: (error as Error).message });
  return res.status(500).json({ error: fallback });
}

tripEstimatedRateRouter.get('/:tripId/estimated-rates', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.list(req.trip!.id));
  } catch (error) {
    sendError(res, error, 'Failed to fetch estimated rates');
  }
});

tripEstimatedRateRouter.put('/:tripId/estimated-rates/:currency', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.set(req.trip!.id, req.params.currency, req.body ?? {}));
  } catch (error) {
    sendError(res, error, 'Failed to save estimated rate');
  }
});

tripEstimatedRateRouter.delete('/:tripId/estimated-rates/:currency', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    await repo.remove(req.trip!.id, req.params.currency);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to remove estimated rate');
  }
});
