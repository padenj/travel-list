// server/routes/tripCashRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { tripAccessMiddleware } from '../middleware/tripAccessMiddleware';
import { CashOnHandRepository } from '../repositories/cashOnHandRepository';
import { knownErrorStatus } from '../utils/httpErrors';

export const tripCashRouter = Router();
const repo = new CashOnHandRepository();

function sendError(res: Response, error: unknown, fallback: string) {
  const status = knownErrorStatus(error);
  if (status !== null) return res.status(status).json({ error: (error as Error).message });
  return res.status(500).json({ error: fallback });
}

tripCashRouter.get('/:tripId/cash', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.balances(req.trip!.id));
  } catch (error) {
    sendError(res, error, 'Failed to fetch cash on hand');
  }
});

tripCashRouter.put('/:tripId/cash/:currency/start', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.setStart(req.trip!.id, req.params.currency, req.body ?? {}));
  } catch (error) {
    sendError(res, error, 'Failed to set starting cash');
  }
});

tripCashRouter.post('/:tripId/cash/:currency/count', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.count(req.trip!.id, req.trip!.family_id, req.params.currency, req.body ?? {}));
  } catch (error) {
    sendError(res, error, 'Failed to count cash');
  }
});

tripCashRouter.delete('/:tripId/cash/entries/:entryId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    await repo.removeEntry(req.trip!.id, req.params.entryId);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to remove cash entry');
  }
});
