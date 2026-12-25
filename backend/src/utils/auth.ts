import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

const JWT_SECRET = process.env.JWT_SECRET ?? 'twiggy-dev-secret-change-in-production';

export interface JwtPayload { userId: string; email: string }
export interface AuthRequest extends Request { userId?: string; userEmail?: string }

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) { res.status(401).json({ error: 'Missing Authorization header' }); return; }
  try {
    const p = verifyToken(h.slice(7));
    req.userId = p.userId; req.userEmail = p.email;
    next();
  } catch { res.status(401).json({ error: 'Invalid or expired token' }); }
}
