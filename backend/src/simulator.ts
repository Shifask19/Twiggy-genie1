import { all, run } from './db';

const STATUS_FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function startOrderSimulator(): void {
  setInterval(() => {
    const active = all(
      `SELECT id, status FROM orders WHERE status NOT IN ('DELIVERED','CANCELLED')`
    );
    for (const order of active) {
      const idx = STATUS_FLOW.indexOf(order.status as string);
      if (idx >= 0 && idx < STATUS_FLOW.length - 1) {
        const next = STATUS_FLOW[idx + 1];
        run(`UPDATE orders SET status=? WHERE id=?`, [next, order.id as string]);
      }
    }
  }, 30_000); // advance every 30 seconds
}
