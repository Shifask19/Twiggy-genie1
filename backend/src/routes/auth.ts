import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuid } from 'uuid';
import { all, get, run } from '../db';
import { signToken, requireAuth, AuthRequest } from '../utils/auth';

const router = Router();

function safeUser(u: any) {
  const { password_hash, ...rest } = u;
  return { ...rest, allergens: JSON.parse(rest.allergens ?? '[]') };
}

router.post('/register', async (req: Request, res: Response) => {
  const { email, password, name, address, lat, lng, diet = 'nonveg', allergens = [], default_budget = 500 } = req.body;
  if (!email || !password) { res.status(400).json({ error: 'email and password required' }); return; }
  if (get('SELECT id FROM users WHERE email=?', [email])) { res.status(409).json({ error: 'Email already registered' }); return; }
  const id = uuid();
  const hash = await bcrypt.hash(password, 10);
  run(`INSERT INTO users(id,email,password_hash,name,address,lat,lng,diet,allergens,default_budget) VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [id, email, hash, name ?? null, address ?? null, lat ?? null, lng ?? null, diet, JSON.stringify(allergens), default_budget]);
  const user = get('SELECT * FROM users WHERE id=?', [id]);
  res.status(201).json({ token: signToken({ userId: id, email }), user: safeUser(user) });
});

router.post('/login', async (req: Request, res: Response) => {
  const { email, password } = req.body;
  const user = get('SELECT * FROM users WHERE email=?', [email]);
  if (!user || !(await bcrypt.compare(password, user.password_hash as string)))
    { res.status(401).json({ error: 'Invalid credentials' }); return; }
  res.json({ token: signToken({ userId: user.id as string, email }), user: safeUser(user) });
});

router.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
  const user = get('SELECT * FROM users WHERE id=?', [req.userId!]);
  if (!user) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(safeUser(user));
});

router.put('/me', requireAuth, (req: AuthRequest, res: Response) => {
  const { name, address, lat, lng, diet, allergens, default_budget } = req.body;
  if (name !== undefined) run('UPDATE users SET name=? WHERE id=?', [name, req.userId!]);
  if (address !== undefined) run('UPDATE users SET address=? WHERE id=?', [address, req.userId!]);
  if (lat !== undefined) run('UPDATE users SET lat=? WHERE id=?', [lat, req.userId!]);
  if (lng !== undefined) run('UPDATE users SET lng=? WHERE id=?', [lng, req.userId!]);
  if (diet !== undefined) run('UPDATE users SET diet=? WHERE id=?', [diet, req.userId!]);
  if (allergens !== undefined) run('UPDATE users SET allergens=? WHERE id=?', [JSON.stringify(allergens), req.userId!]);
  if (default_budget !== undefined) run('UPDATE users SET default_budget=? WHERE id=?', [default_budget, req.userId!]);
  const user = get('SELECT * FROM users WHERE id=?', [req.userId!]);
  res.json(safeUser(user));
});

export default router;
