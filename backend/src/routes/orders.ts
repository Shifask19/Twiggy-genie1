import { Router, Response } from 'express';
import { v4 as uuid } from 'uuid';
import { all, get, run } from '../db';
import { requireAuth, AuthRequest } from '../utils/auth';
import { getETA } from '../utils/geo';

const router = Router();
const BUDGET_WARN = 2000;

router.post('/preview', requireAuth, (req: AuthRequest, res: Response) => {
  const cart = get('SELECT * FROM carts WHERE user_id=?', [req.userId!]);
  if (!cart) { res.status(400).json({ error: 'Cart is empty' }); return; }
  const items = all('SELECT * FROM cart_items WHERE cart_id=?', [cart.id as string]);
  if (!items.length) { res.status(400).json({ error: 'Cart is empty' }); return; }

  const user = get('SELECT * FROM users WHERE id=?', [req.userId!]);
  const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
  const deliveryAddress = req.body.delivery_address ?? user?.address ?? 'Your address';
  const rest = get('SELECT * FROM restaurants WHERE id=?', [cart.restaurant_id as string])!;

  if (rest.is_open !== 1) { res.status(422).json({ error: 'Restaurant is closed' }); return; }

  const expanded = items.map(item => {
    const dish = get('SELECT * FROM dishes WHERE id=?', [item.dish_id as string])!;
    return { dish_id: item.dish_id, name: dish.name, quantity: item.quantity,
             price: dish.price, subtotal: (dish.price as number)*(item.quantity as number), prep_minutes: dish.prep_minutes };
  });
  const total = expanded.reduce((s,i)=>s+(i.subtotal as number),0);
  const maxPrep = Math.max(...expanded.map(i=>i.prep_minutes as number));
  const eta = getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng);
  const expiresAt = new Date(Date.now()+10*60*1000).toISOString();
  const estimatedDelivery = new Date(Date.now()+eta*60*1000).toISOString();
  const tokenId = uuid();

  run(`INSERT INTO confirmation_tokens(id,user_id,cart_snapshot,total,expires_at,used) VALUES(?,?,?,?,?,0)`,
    [tokenId, req.userId!, JSON.stringify(expanded), total, expiresAt]);

  const resp: any = { confirmation_id: tokenId, expires_at: expiresAt, restaurant_name: rest.name,
    items: expanded, total, estimated_eta_minutes: eta, estimated_delivery: estimatedDelivery, delivery_address: deliveryAddress };
  if (total > BUDGET_WARN) resp.warning = `Cart total ₹${total.toFixed(0)} exceeds ₹2000. Please confirm.`;
  res.json(resp);
});

router.post('/', requireAuth, (req: AuthRequest, res: Response) => {
  const { confirmation_id } = req.body;
  if (!confirmation_id) { res.status(400).json({ error: 'confirmation_id required' }); return; }
  const token = get('SELECT * FROM confirmation_tokens WHERE id=? AND user_id=?', [confirmation_id, req.userId!]);
  if (!token) { res.status(400).json({ error: 'Invalid confirmation_id' }); return; }
  if (token.used === 1) { res.status(400).json({ error: 'Confirmation already used' }); return; }
  if (new Date(token.expires_at as string) < new Date()) { res.status(400).json({ error: 'Confirmation expired — preview again' }); return; }

  const cart = get('SELECT * FROM carts WHERE user_id=?', [req.userId!]);
  if (!cart) { res.status(400).json({ error: 'Cart not found' }); return; }
  const rest = get('SELECT * FROM restaurants WHERE id=?', [cart.restaurant_id as string])!;
  if (rest.is_open !== 1) { res.status(422).json({ error: 'Restaurant closed' }); return; }

  const user = get('SELECT * FROM users WHERE id=?', [req.userId!]);
  const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
  const items = JSON.parse(token.cart_snapshot as string) as any[];
  const maxPrep = Math.max(...items.map(i=>i.prep_minutes));
  const eta = getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng);
  const estimatedDelivery = new Date(Date.now()+eta*60*1000).toISOString();
  const orderId = `ORD-${uuid().slice(0,8).toUpperCase()}`;

  run(`INSERT INTO orders(id,user_id,restaurant_id,items,total,status,delivery_address,estimated_delivery)
       VALUES(?,?,?,?,?,'PLACED',?,?)`,
    [orderId, req.userId!, cart.restaurant_id as string, token.cart_snapshot as string,
     token.total as number, user?.address as string ?? 'N/A', estimatedDelivery]);
  run('UPDATE confirmation_tokens SET used=1 WHERE id=?', [token.id as string]);
  run('DELETE FROM cart_items WHERE cart_id=?', [cart.id as string]);
  run('DELETE FROM carts WHERE id=?', [cart.id as string]);

  res.status(201).json({ order_id: orderId, status: 'PLACED', total: token.total,
    restaurant_name: rest.name, estimated_delivery: estimatedDelivery });
});

router.get('/', requireAuth, (req: AuthRequest, res: Response) => {
  const orders = all('SELECT * FROM orders WHERE user_id=? ORDER BY placed_at DESC', [req.userId!]);
  res.json(orders.map(o => ({ ...o, items: JSON.parse(o.items as string ?? '[]') })));
});

router.get('/:id', requireAuth, (req: AuthRequest, res: Response) => {
  const order = get('SELECT * FROM orders WHERE id=? AND user_id=?', [req.params.id, req.userId!]);
  if (!order) { res.status(404).json({ error: 'Order not found' }); return; }
  const rest = get('SELECT name FROM restaurants WHERE id=?', [order.restaurant_id as string]);
  res.json({ ...order, items: JSON.parse(order.items as string ?? '[]'), restaurant_name: rest?.name });
});

router.post('/:id/cancel', requireAuth, (req: AuthRequest, res: Response) => {
  const order = get('SELECT * FROM orders WHERE id=? AND user_id=?', [req.params.id, req.userId!]);
  if (!order) { res.status(404).json({ error: 'Order not found' }); return; }
  if (!['PLACED','ACCEPTED'].includes(order.status as string))
    { res.status(422).json({ error: `Cannot cancel order with status ${order.status}` }); return; }
  run('UPDATE orders SET status=? WHERE id=?', ['CANCELLED', order.id as string]);
  res.json({ success: true, message: 'Order cancelled' });
});

export default router;
