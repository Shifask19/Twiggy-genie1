'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:3001';

export default function Home() {
  const router = useRouter();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ email: '', password: '', name: '', city: 'Bengaluru', diet: 'nonveg', allergens: '', default_budget: 500 });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const endpoint = tab === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body: any = { email: form.email, password: form.password };
      if (tab === 'register') {
        body.name = form.name; body.diet = form.diet; body.default_budget = form.default_budget;
        body.allergens = form.allergens ? form.allergens.split(',').map(s => s.trim()).filter(Boolean) : [];
      }
      const r = await fetch(`${API}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) { setError(data.error ?? 'Something went wrong'); return; }
      localStorage.setItem('twiggy_token', data.token);
      localStorage.setItem('twiggy_user', JSON.stringify(data.user));
      router.push('/chat');
    } catch (e) { setError('Network error'); }
    finally { setLoading(false); }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="text-6xl mb-4">🧞</div>
          <h1 className="text-4xl font-bold text-orange-400">Twiggy Genie</h1>
          <p className="text-gray-400 mt-2">Order food with AI — from any assistant, over MCP</p>
        </div>

        <div className="bg-[#1a1a2e] rounded-2xl p-8 shadow-2xl border border-gray-700">
          <div className="flex mb-6 bg-[#0f0f1a] rounded-lg p-1">
            {(['login','register'] as const).map(t => (
              <button key={t} onClick={() => setTab(t)}
                className={`flex-1 py-2 rounded-md text-sm font-medium transition-all ${tab === t ? 'bg-orange-500 text-white' : 'text-gray-400 hover:text-white'}`}>
                {t === 'login' ? 'Sign In' : 'Sign Up'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4">
            {tab === 'register' && (
              <input className="input" placeholder="Your name" value={form.name} onChange={e => setForm({...form, name: e.target.value})} />
            )}
            <input className="input" type="email" placeholder="Email" required value={form.email} onChange={e => setForm({...form, email: e.target.value})} />
            <input className="input" type="password" placeholder="Password" required value={form.password} onChange={e => setForm({...form, password: e.target.value})} />
            {tab === 'register' && (<>
              <select className="input" value={form.diet} onChange={e => setForm({...form, diet: e.target.value})}>
                <option value="nonveg">Non-Veg</option>
                <option value="veg">Vegetarian</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="jain">Jain</option>
              </select>
              <input className="input" placeholder="Allergens (comma-separated, e.g. peanut,dairy)" value={form.allergens} onChange={e => setForm({...form, allergens: e.target.value})} />
              <input className="input" type="number" placeholder="Default budget (₹)" value={form.default_budget} onChange={e => setForm({...form, default_budget: Number(e.target.value)})} />
            </>)}
            {error && <p className="text-red-400 text-sm bg-red-900/20 p-2 rounded">{error}</p>}
            <button type="submit" disabled={loading}
              className="w-full py-3 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 rounded-lg font-semibold transition-all">
              {loading ? '...' : tab === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 p-4 bg-orange-500/10 rounded-lg border border-orange-500/20 text-xs text-gray-400">
            <p className="font-medium text-orange-400 mb-1">🔌 Connect any MCP client</p>
            <p>MCP endpoint: <code className="text-orange-300">/mcp</code> · Get a test token via <code className="text-orange-300">POST /api/eval/token</code></p>
          </div>
        </div>
      </div>
      <style jsx>{`
        .input { width: 100%; padding: 10px 14px; background: #0f0f1a; border: 1px solid #374151; border-radius: 8px; color: white; outline: none; transition: border-color .2s; }
        .input:focus { border-color: #f97316; }
      `}</style>
    </main>
  );
}
