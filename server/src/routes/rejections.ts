import { Router } from 'express';
import { z, ZodError } from 'zod';
import { HttpError } from '../middleware/error.js';
import {
  clearRejections,
  listRejections,
  removeRejectionAt,
} from '../store/rejectionStore.js';

const IndexParam = z.coerce.number().int().nonnegative();

export const rejectionsRouter = Router();

rejectionsRouter.get('/', async (_req, res, next) => {
  try {
    res.json(await listRejections());
  } catch (err) {
    next(err);
  }
});

rejectionsRouter.delete('/', async (_req, res, next) => {
  try {
    await clearRejections();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

rejectionsRouter.delete('/:index', async (req, res, next) => {
  try {
    const index = IndexParam.parse(req.params.index);
    const list = await removeRejectionAt(index);
    res.json(list);
  } catch (err) {
    if (err instanceof ZodError) {
      return next(new HttpError(400, 'INVALID_INDEX', 'Index must be a non-negative integer'));
    }
    next(err);
  }
});
