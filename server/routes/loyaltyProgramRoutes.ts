// server/routes/loyaltyProgramRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { LoyaltyProgramError, LoyaltyProgramRepository } from '../repositories/loyaltyProgramRepository';

export const loyaltyProgramRouter = Router();
const repo = new LoyaltyProgramRepository();

function familyOf(req: Request, res: Response): string | null {
  const familyId = req.user?.familyId;
  if (!familyId) {
    res.status(403).json({ error: 'Loyalty programs belong to a family' });
    return null;
  }
  return familyId;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof LoyaltyProgramError) return res.status(error.status).json({ error: error.message });
  return res.status(500).json({ error: fallback });
}

loyaltyProgramRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const includeArchived = req.query.includeArchived === '1' || req.query.includeArchived === 'true';
    res.json(await repo.list(familyId, includeArchived));
  } catch (error) {
    sendError(res, error, 'Failed to list loyalty programs');
  }
});

loyaltyProgramRouter.post('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    res.status(201).json(await repo.create(familyId, req.body?.name));
  } catch (error) {
    sendError(res, error, 'Failed to create loyalty program');
  }
});

loyaltyProgramRouter.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const { name, archived } = req.body ?? {};
    res.json(await repo.update(familyId, req.params.id, { name, archived }));
  } catch (error) {
    sendError(res, error, 'Failed to update loyalty program');
  }
});

loyaltyProgramRouter.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    await repo.remove(familyId, req.params.id);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to delete loyalty program');
  }
});
