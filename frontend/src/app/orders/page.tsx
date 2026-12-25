'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:3001';
const STATUS_COLORS: Record<string,string> = {
  PLACED: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  ACCEPTED: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  PREPARING: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  OUT_FOR_DELIVERY: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
  DELIVERED: 'bg-green-500/20 text-green-400 border-green-500/30',
  CANCELLED: 'bg-red-500/20 text-red-400 border-red-500/30',
};

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('twiggy_token');
    if (!token) { router.push('/'); return; }
    fetch(`${API}/api/orders`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(setOrders).finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-[#0f0f1a] p-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <button onClick={() => router.push('/chat')} className="text-gray-400 hover:text-white">← Back</button>
          <h1 className="text-xl font-bold text-orange-400">📦 Your Orders</h1>
        </div>
        {loading ? <p className="text-gray-400">Loading...</p> : orders.length === 0 ? (
          <div className="text-center py-16 text-gray-500">No orders yet. Ask Genie to order something!</div>
        ) : (
          <div className="space-y-4">
            {orders.map((order: any) => (
              <div key={order.id} className="bg-[#1a1a2e] rounded-xl p-5 border border-gray-700">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <p className="font-semibold text-sm">{order.id}</p>
                    <p className="text-gray-400 text-xs">{order.restaurant_name} · {new Date(order.placed_at).toLocaleString()}</p>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full border ${STATUS_COLORS[order.status] ?? 'bg-gray-700 text-gray-300'}`}>{order.status}</span>
                </div>
                <div className="space-y-1 mb-3">
                  {(order.items ?? []).map((item: any, i: number) => (
                    <div key={i} className="flex justify-between text-xs text-gray-300">
                      <span>{item.name} ×{item.quantity}</span>
                      <span className="text-orange-400">₹{item.subtotal}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-sm font-semibold border-t border-gray-700 pt-2">
                  <span className="text-gray-300">Total</span>
                  <span className="text-orange-400">₹{order.total}</span>
                </div>
                {order.estimated_delivery && (
                  <p className="text-xs text-gray-500 mt-1">Est. delivery: {new Date(order.estimated_delivery).toLocaleTimeString()}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
