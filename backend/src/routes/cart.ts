import { Router, Response } from 'express';
import { v4 as uuid } from 'uuid';
import { all, get, run } from '../db';
import { requireAuth, AuthRequest } from '../utils/auth';
import { checkDiet, checkAllergens, Diet } from '../utils/guardrails';

const router = Router();

function expandCart(userId: string) {
  const cart = get('SELECT * FROM carts WHERE user_id=?', [userId]);
  if (!cart) return { items: [], subtotal: 0, restaurant: null };
  const items = all('SELECT * FROM cart_items WHERE cart_id=?', [cart.id as string]);
  const expanded = items.map(item => {
    const dish = get('SELECT * FROM dishes WHERE id=?', [item.dish_id as string]);
    if (!dish) return null;
    return { ...item, dish: { ...dish, jain_friendly: dish.jain_friendly===1, allergens: JSON.parse(dish.allergens as string ?? '[]') } };
  }).filter(Boolean);
  const subtotal = expanded.reduce((s:number,i:any)=>s+(i.dish.price*i.quantity),0);
  const restaurant = get('SELECT id,name,is_open,lat,lng FROM restaurants WHERE id=?', [cart.restaurant_id as string]);
  return { cart_id: cart.id, restaurant_id: cart.restaurant_id,
    restaurant: restaurant ? { ...restaurant, is_open: restaurant.is_open===1 } : null,
    items: expanded, subtotal };
}

function getOrCreateCart(userId: string, restaurantId: string): string {
  const existing = get('SELECT * FROM carts WHERE user_id=?', [userId]);
  if (existing) {
    if (existing.restaurant_id !== restaurantId) {
      run('DELETE FROM cart_items WHERE cart_id=?', [existing.id as string]);
      run('UPDATE carts SET restaurant_id=? WHERE id=?', [restaurantId, existing.id as string]);
    }
    return existing.id as string;
  }
  const id = uuid();
  run('INSERT INTO carts(id,user_id,restaurant_id) VALUES(?,?,?)', [id, userId, restaurantId]);
  return id;
}

router.get('/', requireAuth, (req: AuthRequest, res: Response) => {
  res.json(expandCart(req.userId!));
});

router.post('/items', requireAuth, (req: AuthRequest, res: Response) => {
  const { dish_id, quantity = 1 } = req.body;
  const dish = get('SELECT * FROM dishes WHERE id=?', [dish_id]);
  if (!dish) { res.status(404).json({ error: 'Dish not found' }); return; }
  const rest = get('SELECT * FROM restaurants WHERE id=?', [dish.restaurant_id as string]);
  if (!rest) { res.status(404).json({ error: 'Restaurant not found' }); return; }
  if (rest.is_open !== 1) { res.status(422).json({ error: 'Restaurant is closed.' }); return; }
  const user = get('SELECT * FROM users WHERE id=?', [req.userId!]);
  if (!user) { res.status(401).json({ error: 'User not found' }); return; }

  const dAllergens: string[] = JSON.parse(dish.allergens as string ?? '[]');
  const uAllergens: string[] = JSON.parse(user.allergens as string ?? '[]');
  const dietOk = checkDiet(dish.veg_type as string, dish.jain_friendly===1, user.diet as Diet);
  if (!dietOk.ok) { res.status(422).json({ error: dietOk.reason }); return; }
  const allergOk = checkAllergens(dAllergens, uAllergens);
  if (allergOk.conflict) { res.status(422).json({ error: `Allergen conflict: ${allergOk.offending.join(', ')}` }); return; }

  const cartId = getOrCreateCart(req.userId!, dish.restaurant_id as string);
  const existing = get('SELECT * FROM cart_items WHERE cart_id=? AND dish_id=?', [cartId, dish_id]);
  if (existing) run('UPDATE cart_items SET quantity=quantity+? WHERE id=?', [quantity, existing.id as string]);
  else run('INSERT INTO cart_items(id,cart_id,dish_id,quantity) VALUES(?,?,?,?)', [uuid(), cartId, dish_id, quantity]);

  res.status(201).json(expandCart(req.userId!));
});

router.put('/items/:dish_id', requireAuth, (req: AuthRequest, res: Response) => {
  const { quantity } = req.body;
  const cart = get('SELECT * FROM carts WHERE user_id=?', [req.userId!]);
  if (!cart) { res.status(404).json({ error: 'Cart not found' }); return; }
  const item = get('SELECT * FROM cart_items WHERE cart_id=? AND dish_id=?', [cart.id as string, req.params.dish_id]);
  if (!item) { res.status(404).json({ error: 'Item not in cart' }); return; }
  if (quantity === 0) run('DELETE FROM cart_items WHERE id=?', [item.id as string]);
  else run('UPDATE cart_items SET quantity=? WHERE id=?', [quantity, item.id as string]);
  res.json(expandCart(req.userId!));
});

router.delete('/items/:dish_id', requireAuth, (req: AuthRequest, res: Response) => {
  const cart = get('SELECT * FROM carts WHERE user_id=?', [req.userId!]);
  if (cart) run('DELETE FROM cart_items WHERE cart_id=? AND dish_id=?', [cart.id as string, req.params.dish_id]);
  res.json(expandCart(req.userId!));
});

router.delete('/', requireAuth, (req: AuthRequest, res: Response) => {
  const cart = get('SELECT * FROM carts WHERE user_id=?', [req.userId!]);
  if (cart) { run('DELETE FROM cart_items WHERE cart_id=?', [cart.id as string]); run('DELETE FROM carts WHERE id=?', [cart.id as string]); }
  res.json({ message: 'Cart cleared' });
});

export default router;
