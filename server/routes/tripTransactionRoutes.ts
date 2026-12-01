// server/routes/tripTransactionRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { tripAccessMiddleware } from '../middleware/tripAccessMiddleware';
import { pickTransactionInput, TransactionRepository } from '../repositories/transactionRepository';
import { knownErrorStatus } from '../utils/httpErrors';

export const tripTransactionRouter = Router();
const repo = new TransactionRepository();

function sendError(res: Response, error: unknown, fallback: string) {
  const status = knownErrorStatus(error);
  if (status !== null) return res.status(status).json({ error: (error as Error).message });
  return res.status(500).json({ error: fallback });
}

async function findOnTrip(tripId: string, id: string) {
  const transaction = await repo.getTransactionById(id);
  return transaction && transaction.tripId === tripId ? transaction : null;
}

tripTransactionRouter.get('/:tripId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await repo.getTransactionsForTrip(req.trip!.id));
  } catch (error) {
    sendError(res, error, 'Failed to fetch transactions');
  }
});

tripTransactionRouter.post('/:tripId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.status(201).json(await repo.addTripTransaction(req.trip!.id, pickTransactionInput(req.body)));
  } catch (error) {
    sendError(res, error, 'Failed to add transaction');
  }
});

tripTransactionRouter.patch('/:tripId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findOnTrip(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Transaction not found' });
    res.json(await repo.updateTransaction(req.params.id, pickTransactionInput(req.body)));
  } catch (error) {
    sendError(res, error, 'Failed to update transaction');
  }
});

tripTransactionRouter.delete('/:tripId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findOnTrip(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Transaction not found' });
    await repo.deleteTransaction(req.params.id);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to delete transaction');
  }
});
