// server/routes/expenseCategoryRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { ExpenseCategoryError, ExpenseCategoryRepository } from '../repositories/expenseCategoryRepository';

export const expenseCategoryRouter = Router();
const repo = new ExpenseCategoryRepository();

function familyOf(req: Request, res: Response): string | null {
  const familyId = req.user?.familyId;
  if (!familyId) {
    res.status(403).json({ error: 'Expense categories belong to a family' });
    return null;
  }
  return familyId;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof ExpenseCategoryError) return res.status(error.status).json({ error: error.message });
  return res.status(500).json({ error: fallback });
}

expenseCategoryRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const includeArchived = req.query.includeArchived === '1' || req.query.includeArchived === 'true';
    res.json(await repo.list(familyId, includeArchived));
  } catch (error) {
    sendError(res, error, 'Failed to list expense categories');
  }
});

expenseCategoryRouter.post('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    res.status(201).json(await repo.create(familyId, req.body?.name));
  } catch (error) {
    sendError(res, error, 'Failed to create expense category');
  }
});

expenseCategoryRouter.patch('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    const { name, archived, position } = req.body ?? {};
    res.json(await repo.update(familyId, req.params.id, { name, archived, position }));
  } catch (error) {
    sendError(res, error, 'Failed to update expense category');
  }
});

expenseCategoryRouter.delete('/:id', authMiddleware, async (req: Request, res: Response) => {
  const familyId = familyOf(req, res);
  if (!familyId) return;
  try {
    await repo.remove(familyId, req.params.id);
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to delete expense category');
  }
});
