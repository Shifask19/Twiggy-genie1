'use client';
import { useChat } from 'ai/react';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:3001';

interface CartItem { dish_id: string; name: string; quantity: number; price: number; subtotal: number; veg_type: string }
interface Cart { items: CartItem[]; subtotal: number; restaurant_name: string | null; restaurant_id: string | null }

function VegBadge({ type }: { type: string }) {
  const colors: Record<string,string> = { veg: 'border-green-500 text-green-400', nonveg: 'border-red-500 text-red-400', egg: 'border-yellow-500 text-yellow-400' };
  return <span className={`inline-block w-4 h-4 border-2 ${colors[type] ?? 'border-gray-500'} rounded-sm text-xs flex items-center justify-center`}>{type === 'veg' ? '●' : type === 'egg' ? 'E' : '●'}</span>;
}

export default function ChatPage() {
  const router = useRouter();
  const [token, setToken] = useState<string>('');
  const [cart, setCart] = useState<Cart>({ items: [], subtotal: 0, restaurant_name: null, restaurant_id: null });
  const [toolLog, setToolLog] = useState<Array<{ tool: string; input: any; output: any; ts: number }>>([]);
  const [showTools, setShowTools] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = localStorage.getItem('twiggy_token');
    if (!t) { router.push('/'); return; }
    setToken(t);
  }, []);

  const { messages, input, setInput, handleSubmit, isLoading, append } = useChat({
    api: '/api/chat',
    body: { token },
    onFinish: () => refreshCart(),
    onToolCall: ({ toolCall }) => {
      setToolLog(prev => [...prev, { tool: toolCall.toolName, input: toolCall.args, output: null, ts: Date.now() }]);
    },
  });

  async function refreshCart() {
    if (!token) return;
    try {
      const r = await fetch(`${API}/api/cart`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setCart(await r.json());
    } catch {}
  }

  useEffect(() => { if (token) refreshCart(); }, [token]);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // Update tool log outputs from message tool results
  useEffect(() => {
    const toolResults = messages.flatMap(m => m.toolInvocations ?? []).filter(t => t.state === 'result');
    if (toolResults.length > 0) {
      setToolLog(prev => {
        const updated = [...prev];
        toolResults.forEach(tr => {
          const idx = updated.findIndex(l => l.tool === tr.toolName && l.output === null);
          if (idx >= 0) updated[idx] = { ...updated[idx], output: (tr as any).result };
        });
        return updated;
      });
      refreshCart();
    }
  }, [messages]);

  function logout() { localStorage.clear(); router.push('/'); }

  const quickPrompts = [
    "Order something spicy under ₹300 that arrives in 30 minutes",
    "Show me veg biryani options",
    "I want a Jain meal",
    "What's the fastest option near me?",
  ];

  return (
    <div className="h-screen flex flex-col bg-[#0f0f1a]">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-3 bg-[#1a1a2e] border-b border-gray-700 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🧞</span>
          <span className="font-bold text-orange-400 text-lg">Twiggy Genie</span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowTools(!showTools)}
            className={`text-xs px-3 py-1 rounded-full border transition-all ${showTools ? 'border-orange-500 text-orange-400' : 'border-gray-600 text-gray-400 hover:border-gray-400'}`}>
            🔧 Tools {toolLog.length > 0 && `(${toolLog.length})`}
          </button>
          <button onClick={() => router.push('/orders')} className="text-xs px-3 py-1 rounded-full border border-gray-600 text-gray-400 hover:border-gray-400">📦 Orders</button>
          <button onClick={logout} className="text-xs px-3 py-1 rounded-full border border-gray-600 text-gray-400 hover:text-red-400 hover:border-red-500">Sign out</button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Chat */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-4 space-y-4">
            {messages.length === 0 && (
              <div className="text-center pt-16">
                <div className="text-5xl mb-4">🧞‍♂️</div>
                <h2 className="text-xl font-semibold text-gray-200 mb-2">What would you like to eat?</h2>
                <p className="text-gray-500 text-sm mb-8">I'll find the best options and handle the order for you.</p>
                <div className="grid grid-cols-2 gap-2 max-w-md mx-auto">
                  {quickPrompts.map(p => (
                    <button key={p} onClick={() => append({ role: 'user', content: p })}
                      className="text-left text-xs p-3 bg-[#1a1a2e] border border-gray-700 rounded-xl hover:border-orange-500 transition-all text-gray-300">
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && <span className="mr-2 mt-1 text-lg shrink-0">🧞</span>}
                <div className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user' ? 'bg-orange-500 text-white rounded-br-sm' : 'bg-[#1a1a2e] text-gray-100 rounded-bl-sm'
                }`}>
                  {msg.content && <p className="whitespace-pre-wrap">{msg.content}</p>}
                  {msg.toolInvocations?.map((ti, j) => (
                    <div key={j} className="mt-2 text-xs bg-black/30 rounded-lg p-2 font-mono">
                      <span className="text-orange-400">⚙ {ti.toolName}</span>
                      {ti.state === 'result' && <span className="text-green-400 ml-2">✓</span>}
                      {ti.state === 'call' && <span className="text-yellow-400 ml-2 animate-pulse">...</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <span className="mr-2 text-lg">🧞</span>
                <div className="bg-[#1a1a2e] rounded-2xl rounded-bl-sm px-4 py-3">
                  <div className="flex gap-1 items-center">
                    {[0,1,2].map(i => <span key={i} className="w-2 h-2 bg-orange-400 rounded-full animate-bounce" style={{animationDelay:`${i*0.15}s`}} />)}
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="shrink-0 px-4 py-4 border-t border-gray-700 bg-[#1a1a2e]">
            <div className="flex gap-2">
              <input value={input} onChange={e => setInput(e.target.value)} placeholder="Tell Genie what you want to eat..."
                className="flex-1 bg-[#0f0f1a] border border-gray-600 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-orange-500 transition-colors"
                disabled={isLoading} />
              <button type="submit" disabled={isLoading || !input.trim()}
                className="px-6 py-3 bg-orange-500 hover:bg-orange-600 disabled:opacity-40 rounded-xl font-medium text-sm transition-all">
                Send
              </button>
            </div>
          </form>
        </div>

        {/* Right panel: Cart + Tool log */}
        <div className="w-80 border-l border-gray-700 flex flex-col bg-[#1a1a2e] shrink-0 overflow-hidden">
          {/* Cart */}
          <div className="flex-1 overflow-y-auto scrollbar-thin">
            <div className="p-4 border-b border-gray-700">
              <h3 className="font-semibold text-sm text-gray-300 flex items-center gap-2">
                🛒 Cart {cart.restaurant_name && <span className="text-xs text-gray-500">· {cart.restaurant_name}</span>}
              </h3>
            </div>
            {cart.items.length === 0 ? (
              <div className="p-4 text-center text-gray-500 text-xs">Your cart is empty</div>
            ) : (
              <div className="p-3 space-y-2">
                {cart.items.map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <VegBadge type={item.veg_type} />
                    <span className="flex-1 text-gray-200">{item.name}</span>
                    <span className="text-gray-400">×{item.quantity}</span>
                    <span className="text-orange-400 font-medium">₹{item.subtotal}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-gray-700 flex justify-between font-semibold text-sm">
                  <span className="text-gray-300">Total</span>
                  <span className="text-orange-400">₹{cart.subtotal}</span>
                </div>
                {cart.subtotal > 2000 && (
                  <p className="text-xs text-yellow-400 bg-yellow-900/20 p-2 rounded">⚠️ Over ₹2000 — Genie will ask for confirmation</p>
                )}
              </div>
            )}
          </div>

          {/* Tool log */}
          {showTools && toolLog.length > 0 && (
            <div className="border-t border-gray-700 max-h-64 overflow-y-auto scrollbar-thin">
              <div className="p-3 text-xs text-gray-400 font-medium border-b border-gray-700">Tool calls</div>
              {toolLog.map((log, i) => (
                <div key={i} className="p-2 border-b border-gray-700/50 text-xs">
                  <div className="flex items-center gap-1">
                    <span className="text-orange-400 font-mono">{log.tool}</span>
                    {log.output ? <span className="text-green-500">✓</span> : <span className="text-yellow-500 animate-pulse">…</span>}
                  </div>
                  <div className="text-gray-500 mt-1 font-mono truncate">{JSON.stringify(log.input)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
