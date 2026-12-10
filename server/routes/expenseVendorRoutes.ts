// server/routes/expenseVendorRoutes.ts
import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware';
import { ExpenseVendorRepository } from '../repositories/expenseVendorRepository';

export const expenseVendorRouter = Router();
const repo = new ExpenseVendorRepository();

expenseVendorRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  const familyId = req.user?.familyId;
  if (!familyId) return res.status(403).json({ error: 'Vendors belong to a family' });
  try {
    res.json(await repo.list(familyId));
  } catch (error) {
    res.status(500).json({ error: 'Failed to list vendors' });
  }
});
