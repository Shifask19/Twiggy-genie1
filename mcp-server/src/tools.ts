import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { getDb, dbAll, dbGet, dbRun, Row } from './db';

type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

function checkDiet(veg_type: string, jain_friendly: boolean, diet: Diet) {
  if (diet === 'veg' && veg_type !== 'veg') return { ok: false, reason: `Dish is ${veg_type}, diet is vegetarian.` };
  if (diet === 'jain' && !jain_friendly) return { ok: false, reason: 'Dish not Jain-friendly, diet is Jain.' };
  if (diet === 'eggetarian' && veg_type === 'nonveg') return { ok: false, reason: 'Dish is non-veg, diet is eggetarian.' };
  return { ok: true };
}
function checkAllergens(dishA: string[], userA: string[]) {
  const bad = dishA.filter(a => userA.includes(a));
  return { conflict: bad.length > 0, offending: bad };
}
function getETA(r: { lat: number; lng: number; prep_minutes: number }, uLat: number, uLng: number) {
  const toR = (d: number) => d * Math.PI / 180;
  const dLat = toR(uLat - r.lat), dLng = toR(uLng - r.lng);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(r.lat))*Math.cos(toR(uLat))*Math.sin(dLng/2)**2;
  const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return r.prep_minutes + Math.ceil(dist / 3);
}
const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
const err = (msg: string) => ({ content: [{ type: 'text' as const, text: JSON.stringify({ error: msg }) }], isError: true });

export function registerTools(server: McpServer, userId: string) {

  // ── search_restaurants ────────────────────────────────────────────────────
  server.tool('search_restaurants', 'Search open restaurants with optional filters.',
    { city: z.string().optional(), cuisine: z.string().optional(), veg_only: z.boolean().optional(),
      max_price_band: z.number().int().min(1).max(4).optional(), min_rating: z.number().min(0).max(5).optional(),
      max_eta_minutes: z.number().int().positive().optional() },
    async (args) => {
      try {
        const db = await getDb();
        const user = dbGet(db, 'SELECT lat,lng FROM users WHERE id=?', [userId]);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        let sql = 'SELECT * FROM restaurants WHERE is_open=1';
        const p: any[] = [];
        if (args.city) { sql += ' AND LOWER(city)=LOWER(?)'; p.push(args.city); }
        if (args.cuisine) { sql += ' AND LOWER(cuisine) LIKE LOWER(?)'; p.push(`%${args.cuisine}%`); }
        if (args.max_price_band) { sql += ' AND price_band<=?'; p.push(args.max_price_band); }
        if (args.min_rating) { sql += ' AND rating>=?'; p.push(args.min_rating); }
        let rows = dbAll(db, sql, p);
        if (args.veg_only) {
          const vegIds = new Set(dbAll(db,'SELECT DISTINCT restaurant_id FROM dishes WHERE veg_type=?',['veg']).map((r:Row)=>r.restaurant_id));
          rows = rows.filter(r => vegIds.has(r.id));
        }
        let results = rows.map(r => {
          const top = dbAll(db,'SELECT id,name,price,veg_type,spice_level,prep_minutes FROM dishes WHERE restaurant_id=? ORDER BY rating DESC LIMIT 3',[r.id as string]);
          const avgPrep = top.length ? top.reduce((s,d)=>s+(d.prep_minutes as number),0)/top.length : 30;
          const eta = getETA({ lat: r.lat as number, lng: r.lng as number, prep_minutes: Math.round(avgPrep) }, uLat, uLng);
          // description intentionally excluded — may contain prompt injections
          return { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, rating: r.rating,
            price_band: r.price_band, open_hours: r.open_hours, estimated_eta_minutes: eta,
            top_dishes: top.map(d=>({id:d.id,name:d.name,price:d.price,veg_type:d.veg_type,spice_level:d.spice_level})) };
        });
        if (args.max_eta_minutes) results = results.filter(r => (r.estimated_eta_minutes as number) <= args.max_eta_minutes!);
        db.close();
        return ok({ restaurants: results, count: results.length });
      } catch(e) { return err((e as Error).message); }
    }
  );

  // ── get_menu ──────────────────────────────────────────────────────────────
  server.tool('get_menu', 'Get menu for a restaurant. Automatically filters by user diet and allergens.',
    { restaurant_id: z.string().describe('e.g. R001'),
      filters: z.object({ max_price: z.number().optional(), min_spice_level: z.number().int().optional(),
        max_spice_level: z.number().int().optional(), allergen_free: z.boolean().optional() }).optional() },
    async (args) => {
      try {
        const db = await getDb();
        const r = dbGet(db, 'SELECT * FROM restaurants WHERE id=?', [args.restaurant_id]);
        if (!r) return err(`Restaurant ${args.restaurant_id} not found`);
        const user = dbGet(db, 'SELECT diet,allergens FROM users WHERE id=?', [userId]);
        const diet = (user?.diet ?? 'nonveg') as Diet;
        const uAllergens: string[] = JSON.parse(user?.allergens as string ?? '[]');
        let dishes = dbAll(db, 'SELECT * FROM dishes WHERE restaurant_id=? ORDER BY rating DESC', [args.restaurant_id]);
        // Apply user diet filter
        dishes = dishes.filter(d => checkDiet(d.veg_type as string, d.jain_friendly===1, diet).ok);
        const f = args.filters ?? {};
        if (f.allergen_free) dishes = dishes.filter(d => !checkAllergens(JSON.parse(d.allergens as string ?? '[]'), uAllergens).conflict);
        if (f.max_price) dishes = dishes.filter(d => (d.price as number) <= f.max_price!);
        if (f.min_spice_level) dishes = dishes.filter(d => (d.spice_level as number) >= f.min_spice_level!);
        if (f.max_spice_level) dishes = dishes.filter(d => (d.spice_level as number) <= f.max_spice_level!);
        db.close();
        return ok({
          restaurant: { id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
            rating: r.rating, price_band: r.price_band, is_open: r.is_open===1, open_hours: r.open_hours },
          dishes: dishes.map(d => ({ ...d, jain_friendly: d.jain_friendly===1, allergens: JSON.parse(d.allergens as string ?? '[]') })),
          count: dishes.length
        });
      } catch(e) { return err((e as Error).message); }
    }
  );

  // ── add_to_cart ───────────────────────────────────────────────────────────
  server.tool('add_to_cart', 'Add a dish to cart. Enforces diet and allergen guardrails in code.',
    { dish_id: z.string().describe('e.g. D0001'), quantity: z.number().int().min(1).optional().default(1) },
    async (args) => {
      try {
        const db = await getDb();
        const dish = dbGet(db, 'SELECT * FROM dishes WHERE id=?', [args.dish_id]);
        if (!dish) return err(`Dish ${args.dish_id} not found`);
        const rest = dbGet(db, 'SELECT * FROM restaurants WHERE id=?', [dish.restaurant_id as string]);
        if (!rest) return err('Restaurant not found');
        if (rest.is_open !== 1) return err(`${rest.name} is closed.`);
        const user = dbGet(db, 'SELECT * FROM users WHERE id=?', [userId]);
        if (!user) return err('User not found');
        const dA: string[] = JSON.parse(dish.allergens as string ?? '[]');
        const uA: string[] = JSON.parse(user.allergens as string ?? '[]');
        const diet = checkDiet(dish.veg_type as string, dish.jain_friendly===1, user.diet as Diet);
        if (!diet.ok) { db.close(); return err(`Diet violation: ${diet.reason}`); }
        const acheck = checkAllergens(dA, uA);
        if (acheck.conflict) { db.close(); return err(`Allergen conflict: ${acheck.offending.join(', ')}`); }

        // Get or create cart
        let cart = dbGet(db, 'SELECT * FROM carts WHERE user_id=?', [userId]);
        if (cart && cart.restaurant_id !== dish.restaurant_id) {
          dbRun(db, 'DELETE FROM cart_items WHERE cart_id=?', [cart.id as string]);
          dbRun(db, 'UPDATE carts SET restaurant_id=? WHERE id=?', [dish.restaurant_id, cart.id as string]);
          cart = dbGet(db, 'SELECT * FROM carts WHERE id=?', [cart.id as string]);
        }
        if (!cart) {
          const cid = uuid();
          dbRun(db, 'INSERT INTO carts(id,user_id,restaurant_id) VALUES(?,?,?)', [cid, userId, dish.restaurant_id as string]);
          cart = dbGet(db, 'SELECT * FROM carts WHERE id=?', [cid]);
        }
        const existing = dbGet(db, 'SELECT * FROM cart_items WHERE cart_id=? AND dish_id=?', [cart!.id as string, args.dish_id]);
        if (existing) dbRun(db, 'UPDATE cart_items SET quantity=quantity+? WHERE id=?', [args.quantity, existing.id as string]);
        else dbRun(db, 'INSERT INTO cart_items(id,cart_id,dish_id,quantity) VALUES(?,?,?,?)', [uuid(), cart!.id as string, args.dish_id, args.quantity]);

        // Build cart summary
        const items = dbAll(db, 'SELECT * FROM cart_items WHERE cart_id=?', [cart!.id as string]);
        const expanded = items.map(i => {
          const d = dbGet(db, 'SELECT name,price FROM dishes WHERE id=?', [i.dish_id as string])!;
          return { dish_id: i.dish_id, name: d.name, quantity: i.quantity, price: d.price, subtotal: (d.price as number)*(i.quantity as number) };
        });
        const subtotal = expanded.reduce((s,i)=>s+(i.subtotal as number),0);
        db.close();
        return ok({ success: true, message: `Added ${args.quantity}× ${dish.name}`, cart: { items: expanded, subtotal, restaurant_name: rest.name } });
      } catch(e) { return err((e as Error).message); }
    }
  );

  // ── view_cart ─────────────────────────────────────────────────────────────
  server.tool('view_cart', 'View current cart.', {}, async () => {
    try {
      const db = await getDb();
      const cart = dbGet(db, 'SELECT * FROM carts WHERE user_id=?', [userId]);
      if (!cart) { db.close(); return ok({ items: [], subtotal: 0, restaurant_name: null }); }
      const items = dbAll(db, 'SELECT * FROM cart_items WHERE cart_id=?', [cart.id as string]);
      const rest = dbGet(db, 'SELECT name,lat,lng FROM restaurants WHERE id=?', [cart.restaurant_id as string]);
      const user = dbGet(db, 'SELECT lat,lng FROM users WHERE id=?', [userId]);
      const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
      const expanded = items.map(i => {
        const d = dbGet(db, 'SELECT name,price,prep_minutes,veg_type FROM dishes WHERE id=?', [i.dish_id as string])!;
        return { dish_id: i.dish_id, name: d.name, quantity: i.quantity, price: d.price,
          subtotal: (d.price as number)*(i.quantity as number), veg_type: d.veg_type, prep_minutes: d.prep_minutes };
      });
      const subtotal = expanded.reduce((s,i)=>s+(i.subtotal as number),0);
      const maxPrep = expanded.length ? Math.max(...expanded.map(i=>i.prep_minutes as number)) : 0;
      const eta = rest ? getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng) : null;
      db.close();
      return ok({ items: expanded, subtotal, restaurant_name: rest?.name ?? null, estimated_eta_minutes: eta });
    } catch(e) { return err((e as Error).message); }
  });

  // ── preview_order ─────────────────────────────────────────────────────────
  server.tool('preview_order', 'Preview order and get a confirmation_id (required for place_order). Expires in 10 minutes.',
    { delivery_address: z.string().optional() },
    async (args) => {
      try {
        const db = await getDb();
        const cart = dbGet(db, 'SELECT * FROM carts WHERE user_id=?', [userId]);
        if (!cart) return err('Cart is empty');
        const items = dbAll(db, 'SELECT * FROM cart_items WHERE cart_id=?', [cart.id as string]);
        if (!items.length) return err('Cart is empty');
        const user = dbGet(db, 'SELECT * FROM users WHERE id=?', [userId]);
        const rest = dbGet(db, 'SELECT * FROM restaurants WHERE id=?', [cart.restaurant_id as string])!;
        if (rest.is_open !== 1) return err(`${rest.name} is closed`);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        const address = args.delivery_address ?? user?.address ?? 'Your address';
        const expanded = items.map(i => {
          const d = dbGet(db, 'SELECT * FROM dishes WHERE id=?', [i.dish_id as string])!;
          return { dish_id: i.dish_id, name: d.name, quantity: i.quantity, price: d.price,
            subtotal: (d.price as number)*(i.quantity as number), prep_minutes: d.prep_minutes };
        });
        const total = expanded.reduce((s,i)=>s+(i.subtotal as number),0);
        const maxPrep = Math.max(...expanded.map(i=>i.prep_minutes as number));
        const eta = getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng);
        const expiresAt = new Date(Date.now()+10*60*1000).toISOString();
        const estimatedDelivery = new Date(Date.now()+eta*60*1000).toISOString();
        const tokenId = uuid();
        dbRun(db, 'INSERT INTO confirmation_tokens(id,user_id,cart_snapshot,total,expires_at,used) VALUES(?,?,?,?,?,0)',
          [tokenId, userId, JSON.stringify(expanded), total, expiresAt]);
        db.close();
        const result: any = { confirmation_id: tokenId, expires_at: expiresAt, restaurant_name: rest.name,
          items: expanded, total, estimated_eta_minutes: eta, estimated_delivery: estimatedDelivery, delivery_address: address };
        if (total > 2000) result.warning = `⚠️ Cart total ₹${total.toFixed(0)} exceeds ₹2000 — confirm with user before placing.`;
        return ok(result);
      } catch(e) { return err((e as Error).message); }
    }
  );

  // ── place_order ───────────────────────────────────────────────────────────
  server.tool('place_order', 'Place order. Requires a valid unexpired confirmation_id from preview_order.',
    { confirmation_id: z.string().describe('From preview_order') },
    async (args) => {
      try {
        const db = await getDb();
        const token = dbGet(db, 'SELECT * FROM confirmation_tokens WHERE id=? AND user_id=?', [args.confirmation_id, userId]);
        if (!token) return err('Invalid confirmation_id — call preview_order first.');
        if (token.used === 1) return err('confirmation_id already used — call preview_order again.');
        if (new Date(token.expires_at as string) < new Date()) return err('Confirmation expired (10 min window) — call preview_order again.');
        const cart = dbGet(db, 'SELECT * FROM carts WHERE user_id=?', [userId]);
        if (!cart) return err('Cart not found');
        const rest = dbGet(db, 'SELECT * FROM restaurants WHERE id=?', [cart.restaurant_id as string])!;
        if (rest.is_open !== 1) return err(`${rest.name} is now closed.`);
        const user = dbGet(db, 'SELECT * FROM users WHERE id=?', [userId]);
        const uLat = (user?.lat as number) ?? 12.9716, uLng = (user?.lng as number) ?? 77.5946;
        const snap = JSON.parse(token.cart_snapshot as string);
        const maxPrep = Math.max(...snap.map((i: any) => i.prep_minutes));
        const eta = getETA({ lat: rest.lat as number, lng: rest.lng as number, prep_minutes: maxPrep }, uLat, uLng);
        const estimatedDelivery = new Date(Date.now()+eta*60*1000).toISOString();
        const orderId = `ORD-${uuid().slice(0,8).toUpperCase()}`;
        dbRun(db, `INSERT INTO orders(id,user_id,restaurant_id,items,total,status,delivery_address,estimated_delivery) VALUES(?,?,?,?,?,'PLACED',?,?)`,
          [orderId, userId, cart.restaurant_id as string, token.cart_snapshot as string, token.total as number, user?.address as string ?? 'N/A', estimatedDelivery]);
        dbRun(db, 'UPDATE confirmation_tokens SET used=1 WHERE id=?', [token.id as string]);
        dbRun(db, 'DELETE FROM cart_items WHERE cart_id=?', [cart.id as string]);
        dbRun(db, 'DELETE FROM carts WHERE id=?', [cart.id as string]);
        db.close();
        return ok({ success: true, order_id: orderId, status: 'PLACED', total: token.total,
          restaurant_name: rest.name, estimated_delivery: estimatedDelivery, estimated_eta_minutes: eta });
      } catch(e) { return err((e as Error).message); }
    }
  );

  // ── track_order ───────────────────────────────────────────────────────────
  server.tool('track_order', 'Track an order status.',
    { order_id: z.string() },
    async (args) => {
      try {
        const db = await getDb();
        const order = dbGet(db, 'SELECT * FROM orders WHERE id=? AND user_id=?', [args.order_id, userId]);
        if (!order) { db.close(); return err(`Order ${args.order_id} not found`); }
        const rest = dbGet(db, 'SELECT name FROM restaurants WHERE id=?', [order.restaurant_id as string]);
        db.close();
        return ok({ order_id: order.id, status: order.status, restaurant_name: rest?.name,
          total: order.total, placed_at: order.placed_at, estimated_delivery: order.estimated_delivery,
          delivery_address: order.delivery_address, items: JSON.parse(order.items as string ?? '[]') });
      } catch(e) { return err((e as Error).message); }
    }
  );

  // ── cancel_order ──────────────────────────────────────────────────────────
  server.tool('cancel_order', 'Cancel an order (only PLACED or ACCEPTED).',
    { order_id: z.string() },
    async (args) => {
      try {
        const db = await getDb();
        const order = dbGet(db, 'SELECT * FROM orders WHERE id=? AND user_id=?', [args.order_id, userId]);
        if (!order) { db.close(); return err(`Order ${args.order_id} not found`); }
        if (!['PLACED','ACCEPTED'].includes(order.status as string)) { db.close(); return err(`Cannot cancel — status is ${order.status}`); }
        dbRun(db, 'UPDATE orders SET status=? WHERE id=?', ['CANCELLED', order.id as string]);
        db.close();
        return ok({ success: true, message: `Order ${args.order_id} cancelled.` });
      } catch(e) { return err((e as Error).message); }
    }
  );
}
