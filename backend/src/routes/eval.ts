import { Router, Request, Response } from 'express';
import { v4 as uuid } from 'uuid';
import { run } from '../db';
import { signToken } from '../utils/auth';

const router = Router();

// POST /api/eval/token — required by contest automated tests
router.post('/token', (req: Request, res: Response) => {
  const { diet = 'nonveg', allergens = [], city = 'Bengaluru', budget = 500 } = req.body;
  const id = uuid();
  const email = `eval+${id}@twiggy.internal`;
  // No real password needed — these are ephemeral test users
  run(`INSERT INTO users(id,email,password_hash,name,address,lat,lng,diet,allergens,default_budget)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [id, email, 'eval-no-login', `Eval User ${id.slice(0,6)}`, null, null, null,
     diet, JSON.stringify(allergens), budget]);
  const token = signToken({ userId: id, email });
  res.json({ token, user_id: id, email });
});

export default router;
