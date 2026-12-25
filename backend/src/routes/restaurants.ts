import { Router, Response } from 'express';
import { all, get } from '../db';
import { requireAuth, AuthRequest } from '../utils/auth';
import { getETA } from '../utils/geo';

const router = Router();

function parseDish(d: any) {
  return { ...d, jain_friendly: d.jain_friendly === 1, allergens: JSON.parse(d.allergens ?? '[]') };
}

router.get('/', requireAuth, (req: AuthRequest, res: Response) => {
  const { city, cuisine, veg_only, max_price_band, min_rating, max_eta_minutes } = req.query as Record<string,string>;
  let sql = 'SELECT * FROM restaurants WHERE 1=1';
  const p: any[] = [];
  if (city) { sql += ' AND LOWER(city)=LOWER(?)'; p.push(city); }
  if (cuisine) { sql += ' AND LOWER(cuisine) LIKE LOWER(?)'; p.push(`%${cuisine}%`); }
  if (max_price_band) { sql += ' AND price_band<=?'; p.push(Number(max_price_band)); }
  if (min_rating) { sql += ' AND rating>=?'; p.push(Number(min_rating)); }
  let rows = all(sql, p);

  const user = get('SELECT lat,lng FROM users WHERE id=?', [req.userId!]);
  const uLat = (user?.lat as number) ?? 12.9716;
  const uLng = (user?.lng as number) ?? 77.5946;

  let results = rows.map(r => {
    const topDishes = all('SELECT * FROM dishes WHERE restaurant_id=? ORDER BY rating DESC LIMIT 5', [r.id as string]);
    const avgPrep = topDishes.length ? topDishes.reduce((s,d)=>s+(d.prep_minutes as number),0)/topDishes.length : 30;
    const eta = getETA({ lat: r.lat as number, lng: r.lng as number, prep_minutes: Math.round(avgPrep) }, uLat, uLng);
    return { ...r, is_open: r.is_open === 1, estimated_eta_minutes: eta,
      top_dishes: topDishes.map(d => ({ id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, spice_level: d.spice_level })) };
  });

  if (veg_only === 'true') {
    const vegIds = new Set(all('SELECT DISTINCT restaurant_id FROM dishes WHERE veg_type=?', ['veg']).map((x:any)=>x.restaurant_id));
    results = results.filter(r => vegIds.has(r.id));
  }
  if (max_eta_minutes) results = results.filter(r => r.estimated_eta_minutes <= Number(max_eta_minutes));

  res.json(results);
});

router.get('/:id', requireAuth, (req: AuthRequest, res: Response) => {
  const r = get('SELECT * FROM restaurants WHERE id=?', [req.params.id]);
  if (!r) { res.status(404).json({ error: 'Not found' }); return; }
  res.json({ ...r, is_open: r.is_open === 1 });
});

router.get('/:id/menu', requireAuth, (req: AuthRequest, res: Response) => {
  const r = get('SELECT * FROM restaurants WHERE id=?', [req.params.id]);
  if (!r) { res.status(404).json({ error: 'Not found' }); return; }
  const dishes = all('SELECT * FROM dishes WHERE restaurant_id=? ORDER BY rating DESC', [req.params.id]);
  res.json({ restaurant: { ...r, is_open: r.is_open === 1 }, dishes: dishes.map(parseDish) });
});

export default router;
