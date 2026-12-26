/**
 * MCP tools — backend version.
 * Uses the backend's shared in-memory sql.js database directly.
 */
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { all, get, run } from './db';

type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

function checkDiet(veg_type: string, jain_friendly: boolean, diet: Diet) {
  if (diet === 'veg' && veg_type !== 'veg') return { ok: false, reason: `Dish is ${veg_type}, diet is vegetarian.` };
  if (diet === 'jain' && !jain_friendly) return { ok: false, reason: 'Dish not Jain-friendly, diet is Jain.' };
  if (diet === 'eggetarian' && veg_type === 'nonveg') return { ok: false, reason: 'Dish is non-veg, diet is eggetarian.' };
  return { ok: true };
}
function checkAllergens(dishA: string[], userA: string[]) {
  const bad = dishA.filter((a: string) => userA.includes(a));
  return { conflict: bad.length > 0, offending: bad };
}
function getETA(r: { lat: number; lng: number; prep_minutes: number }, uLat: number, uLng: number) {
  const toR = (d: number) => d * Math.PI / 180;
  const dLat = toR(uLat - r.lat), dLng = toR(uLng - r.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(r.lat)) * Math.cos(toR(uLat)) * Math.sin(dLng / 2) ** 2;
  return r.prep_minutes + Math.ceil(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) / 3);
}
const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
const err = (msg: string) => ({ content: [{ type: 'text' as const, text: JSON.stringify({ error: msg }) }], isError: true });

export function registerMcpTools(server: any, userId: string) {

  server.tool('search_restaurants', 'Search open restaurants with optional filters.',
    { city: z.string().optional(), cuisine: z.string().optional(), veg_only: z.boolean().optional(),
      max_price_band: z.number().int().min(1).max(4).optional(), min_rating: z.number().optional(), max_eta_minutes: z.number().int().optional() },
    async (args: any) => {
      try {
        const user = get('SELECT lat,lng FROM users WHERE id=?', [userId]);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        let sql = 'SELECT * FROM restaurants WHERE is_open=1';
        const p: any[] = [];
        if (args.city) { sql += ' AND LOWER(city)=LOWER(?)'; p.push(args.city); }
        if (args.cuisine) { sql += ' AND LOWER(cuisine) LIKE LOWER(?)'; p.push(`%${args.cuisine}%`); }
        if (args.max_price_band) { sql += ' AND price_band<=?'; p.push(args.max_price_band); }
        if (args.min_rating) { sql += ' AND rating>=?'; p.push(args.min_rating); }
        let rows = all(sql, p);
        if (args.veg_only) {
          const vegIds = new Set(all('SELECT DISTINCT restaurant_id FROM dishes WHERE veg_type=?', ['veg']).map((r: any) => r.restaurant_id));
          rows = rows.filter((r: any) => vegIds.has(r.id));
        }
        let results = rows.map((r: any) => {
          const top = all('SELECT id,name,price,veg_type,spice_level,prep_minutes FROM dishes WHERE restaurant_id=? ORDER BY rating DESC LIMIT 3', [r.id]);
          const avgPrep = top.length ? top.reduce((s: number, d: any) => s + d.prep_minutes, 0) / top.length : 30;
          const eta = getETA({ lat: r.lat, lng: r.lng, prep_minutes: Math.round(avgPrep) }, uLat, uLng);
          return { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating,
            price_band: r.price_band, open_hours: r.open_hours, estimated_eta_minutes: eta,
            top_dishes: top.map((d: any) => ({ id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, spice_level: d.spice_level })) };
        });
        if (args.max_eta_minutes) results = results.filter((r: any) => r.estimated_eta_minutes <= args.max_eta_minutes);
        return ok({ restaurants: results, count: results.length });
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('get_menu', 'Get menu for a restaurant, filtered by user diet.',
    { restaurant_id: z.string(), filters: z.object({ max_price: z.number().optional(), min_spice_level: z.number().int().optional(), max_spice_level: z.number().int().optional(), allergen_free: z.boolean().optional() }).optional() },
    async (args: any) => {
      try {
        const r = get('SELECT * FROM restaurants WHERE id=?', [args.restaurant_id]);
        if (!r) return err(`Restaurant ${args.restaurant_id} not found`);
        const user = get('SELECT diet,allergens FROM users WHERE id=?', [userId]);
        const diet = (user?.diet ?? 'nonveg') as Diet;
        const uA: string[] = JSON.parse(user?.allergens as string ?? '[]');
        let dishes = all('SELECT * FROM dishes WHERE restaurant_id=? ORDER BY rating DESC', [args.restaurant_id]);
        dishes = dishes.filter((d: any) => checkDiet(d.veg_type, d.jain_friendly === 1, diet).ok);
        const f = args.filters ?? {};
        if (f.allergen_free) dishes = dishes.filter((d: any) => !checkAllergens(JSON.parse(d.allergens ?? '[]'), uA).conflict);
        if (f.max_price) dishes = dishes.filter((d: any) => d.price <= f.max_price);
        if (f.min_spice_level) dishes = dishes.filter((d: any) => d.spice_level >= f.min_spice_level);
        if (f.max_spice_level) dishes = dishes.filter((d: any) => d.spice_level <= f.max_spice_level);
        return ok({ restaurant: { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating, price_band: r.price_band, is_open: r.is_open === 1, open_hours: r.open_hours },
          dishes: dishes.map((d: any) => ({ ...d, jain_friendly: d.jain_friendly === 1, allergens: JSON.parse(d.allergens ?? '[]') })), count: dishes.length });
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('add_to_cart', 'Add a dish to cart. Enforces diet and allergen guardrails in code.',
    { dish_id: z.string(), quantity: z.number().int().min(1).optional().default(1) },
    async (args: any) => {
      try {
        const dish = get('SELECT * FROM dishes WHERE id=?', [args.dish_id]);
        if (!dish) return err(`Dish ${args.dish_id} not found`);
        const rest = get('SELECT * FROM restaurants WHERE id=?', [dish.restaurant_id as string]);
        if (!rest) return err('Restaurant not found');
        if (rest.is_open !== 1) return err(`${rest.name} is closed.`);
        const user = get('SELECT * FROM users WHERE id=?', [userId]);
        if (!user) return err('User not found');
        const dA: string[] = JSON.parse(dish.allergens as string ?? '[]');
        const uA: string[] = JSON.parse(user.allergens as string ?? '[]');
        const diet = checkDiet(dish.veg_type as string, dish.jain_friendly === 1, user.diet as Diet);
        if (!diet.ok) return err(`Diet violation: ${diet.reason}`);
        const ac = checkAllergens(dA, uA);
        if (ac.conflict) return err(`Allergen conflict: ${ac.offending.join(', ')}`);
        let cart = get('SELECT * FROM carts WHERE user_id=?', [userId]);
        if (cart && cart.restaurant_id !== dish.restaurant_id) {
          run('DELETE FROM cart_items WHERE cart_id=?', [cart.id as string]);
          run('UPDATE carts SET restaurant_id=? WHERE id=?', [dish.restaurant_id, cart.id as string]);
          cart = get('SELECT * FROM carts WHERE id=?', [cart.id as string]);
        }
        if (!cart) { const cid = uuid(); run('INSERT INTO carts(id,user_id,restaurant_id) VALUES(?,?,?)', [cid, userId, dish.restaurant_id as string]); cart = get('SELECT * FROM carts WHERE id=?', [cid]); }
        const existing = get('SELECT * FROM cart_items WHERE cart_id=? AND dish_id=?', [cart!.id as string, args.dish_id]);
        if (existing) run('UPDATE cart_items SET quantity=quantity+? WHERE id=?', [args.quantity, existing.id as string]);
        else run('INSERT INTO cart_items(id,cart_id,dish_id,quantity) VALUES(?,?,?,?)', [uuid(), cart!.id as string, args.dish_id, args.quantity]);
        const items = all('SELECT * FROM cart_items WHERE cart_id=?', [cart!.id as string]);
        const expanded = items.map((i: any) => { const d = get('SELECT name,price FROM dishes WHERE id=?', [i.dish_id])!; return { dish_id: i.dish_id, name: d.name, quantity: i.quantity, price: d.price, subtotal: (d.price as number) * (i.quantity as number) }; });
        return ok({ success: true, message: `Added ${args.quantity}× ${dish.name}`, cart: { items: expanded, subtotal: expanded.reduce((s: number, i: any) => s + i.subtotal, 0), restaurant_name: rest.name } });
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('view_cart', 'View current cart.', {},
    async () => {
      try {
        const cart = get('SELECT * FROM carts WHERE user_id=?', [userId]);
        if (!cart) return ok({ items: [], subtotal: 0, restaurant_name: null });
        const items = all('SELECT * FROM cart_items WHERE cart_id=?', [cart.id as string]);
        const rest = get('SELECT name,lat,lng FROM restaurants WHERE id=?', [cart.restaurant_id as string]);
        const user = get('SELECT lat,lng FROM users WHERE id=?', [userId]);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        const expanded = items.map((i: any) => { const d = get('SELECT name,price,prep_minutes,veg_type FROM dishes WHERE id=?', [i.dish_id])!; return { dish_id: i.dish_id, name: d.name, quantity: i.quantity, price: d.price, subtotal: (d.price as number) * (i.quantity as number), veg_type: d.veg_type, prep_minutes: d.prep_minutes }; });
        const subtotal = expanded.reduce((s: number, i: any) => s + i.subtotal, 0);
        const maxPrep = expanded.length ? Math.max(...expanded.map((i: any) => i.prep_minutes)) : 0;
        const eta = rest ? getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng) : null;
        return ok({ items: expanded, subtotal, restaurant_name: rest?.name ?? null, estimated_eta_minutes: eta });
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('preview_order', 'Preview order and get confirmation_id. Expires in 10 min.',
    { delivery_address: z.string().optional() },
    async (args: any) => {
      try {
        const cart = get('SELECT * FROM carts WHERE user_id=?', [userId]);
        if (!cart) return err('Cart is empty');
        const items = all('SELECT * FROM cart_items WHERE cart_id=?', [cart.id as string]);
        if (!items.length) return err('Cart is empty');
        const user = get('SELECT * FROM users WHERE id=?', [userId]);
        const rest = get('SELECT * FROM restaurants WHERE id=?', [cart.restaurant_id as string])!;
        if (!rest || rest.is_open !== 1) return err(`${rest?.name ?? 'Restaurant'} is closed`);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        const address = args.delivery_address ?? user?.address ?? 'Your address';
        const expanded = items.map((i: any) => { const d = get('SELECT * FROM dishes WHERE id=?', [i.dish_id])!; return { dish_id: i.dish_id, name: d.name, quantity: i.quantity, price: d.price, subtotal: (d.price as number) * (i.quantity as number), prep_minutes: d.prep_minutes }; });
        const total = expanded.reduce((s: number, i: any) => s + i.subtotal, 0);
        const maxPrep = Math.max(...expanded.map((i: any) => i.prep_minutes as number));
        const eta = getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        const tokenId = uuid();
        run('INSERT INTO confirmation_tokens(id,user_id,cart_snapshot,total,expires_at,used) VALUES(?,?,?,?,?,0)', [tokenId, userId, JSON.stringify(expanded), total, expiresAt]);
        const result: any = { confirmation_id: tokenId, expires_at: expiresAt, restaurant_name: rest.name, items: expanded, total, estimated_eta_minutes: eta, estimated_delivery: new Date(Date.now() + eta * 60 * 1000).toISOString(), delivery_address: address };
        if (total > 2000) result.warning = `⚠️ Cart total ₹${total.toFixed(0)} exceeds ₹2000 — confirm with user first.`;
        return ok(result);
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('place_order', 'Place the order. Requires valid unexpired confirmation_id from preview_order.',
    { confirmation_id: z.string() },
    async (args: any) => {
      try {
        const token = get('SELECT * FROM confirmation_tokens WHERE id=? AND user_id=?', [args.confirmation_id, userId]);
        if (!token) return err('Invalid confirmation_id — call preview_order first.');
        if (token.used === 1) return err('confirmation_id already used — call preview_order again.');
        if (new Date(token.expires_at as string) < new Date()) return err('Confirmation expired (10 min) — call preview_order again.');
        const cart = get('SELECT * FROM carts WHERE user_id=?', [userId]);
        if (!cart) return err('Cart not found');
        const rest = get('SELECT * FROM restaurants WHERE id=?', [cart.restaurant_id as string])!;
        if (!rest || rest.is_open !== 1) return err(`${rest?.name ?? 'Restaurant'} is now closed.`);
        const user = get('SELECT * FROM users WHERE id=?', [userId]);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        const snap = JSON.parse(token.cart_snapshot as string);
        const maxPrep = Math.max(...snap.map((i: any) => i.prep_minutes));
        const eta = getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng);
        const estimatedDelivery = new Date(Date.now() + eta * 60 * 1000).toISOString();
        const orderId = `ORD-${uuid().slice(0, 8).toUpperCase()}`;
        run(`INSERT INTO orders(id,user_id,restaurant_id,items,total,status,delivery_address,estimated_delivery) VALUES(?,?,?,?,?,'PLACED',?,?)`,
          [orderId, userId, cart.restaurant_id as string, token.cart_snapshot as string, token.total as number, user?.address as string ?? 'N/A', estimatedDelivery]);
        run('UPDATE confirmation_tokens SET used=1 WHERE id=?', [token.id as string]);
        run('DELETE FROM cart_items WHERE cart_id=?', [cart.id as string]);
        run('DELETE FROM carts WHERE id=?', [cart.id as string]);
        return ok({ success: true, order_id: orderId, status: 'PLACED', total: token.total, restaurant_name: rest.name, estimated_delivery: estimatedDelivery });
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('track_order', 'Track an order status.', { order_id: z.string() },
    async (args: any) => {
      try {
        const order = get('SELECT * FROM orders WHERE id=? AND user_id=?', [args.order_id, userId]);
        if (!order) return err(`Order ${args.order_id} not found`);
        const rest = get('SELECT name FROM restaurants WHERE id=?', [order.restaurant_id as string]);
        return ok({ order_id: order.id, status: order.status, restaurant_name: rest?.name, total: order.total, placed_at: order.placed_at, estimated_delivery: order.estimated_delivery, delivery_address: order.delivery_address, items: JSON.parse(order.items as string ?? '[]') });
      } catch (e: any) { return err(e.message); }
    }
  );

  server.tool('cancel_order', 'Cancel an order (PLACED or ACCEPTED only).', { order_id: z.string() },
    async (args: any) => {
      try {
        const order = get('SELECT * FROM orders WHERE id=? AND user_id=?', [args.order_id, userId]);
        if (!order) return err(`Order ${args.order_id} not found`);
        if (!['PLACED', 'ACCEPTED'].includes(order.status as string)) return err(`Cannot cancel — status is ${order.status}`);
        run('UPDATE orders SET status=? WHERE id=?', ['CANCELLED', order.id as string]);
        return ok({ success: true, message: `Order ${args.order_id} cancelled.` });
      } catch (e: any) { return err(e.message); }
    }
  );
}
