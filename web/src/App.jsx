import { useState, useEffect } from 'react';
import API from './api';
import Dashboard from './Dashboard';
import { Receipt } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState(null);
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    const savedToken = localStorage.getItem('token');
    if (savedUser && savedToken) {
      setUser(JSON.parse(savedUser));
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const payload = isRegister
        ? { name: form.name, email: form.email, password: form.password }
        : { email: form.email, password: form.password };

      const res = await API.post(endpoint, payload);
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      setUser(res.data.user);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Check if backend is running.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setForm({ name: '', email: '', password: '' });
  };

  if (user) {
    return <Dashboard user={user} onLogout={handleLogout} />;
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', color: '#f8fafc', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 400, background: '#1e293b', padding: 32, borderRadius: 14, border: '1px solid #334155', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <Receipt size={30} color="#10b981" />
          <h1 style={{ margin: 0, fontSize: 24, color: '#f8fafc' }}>Splitwise-AI</h1>
        </div>

        <h2 style={{ margin: '0 0 16px', fontSize: 18, color: '#e2e8f0' }}>
          {isRegister ? 'Create your account' : 'Sign in to continue'}
        </h2>

        {error && (
          <div style={{ background: '#450a0a', border: '1px solid #991b1b', color: '#fca5a5', padding: '10px 12px', borderRadius: 8, marginBottom: 14, fontSize: 14 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {isRegister && (
            <input
              type="text"
              placeholder="Full name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              style={{ padding: 11, borderRadius: 8, border: '1px solid #475569', background: '#0f172a', color: '#f8fafc', fontSize: 15, outline: 'none' }}
            />
          )}
          <input
            type="email"
            placeholder="Email address"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            style={{ padding: 11, borderRadius: 8, border: '1px solid #475569', background: '#0f172a', color: '#f8fafc', fontSize: 15, outline: 'none' }}
          />
          <input
            type="password"
            placeholder="Password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            style={{ padding: 11, borderRadius: 8, border: '1px solid #475569', background: '#0f172a', color: '#f8fafc', fontSize: 15, outline: 'none' }}
          />

          <button
            type="submit"
            disabled={loading}
            style={{ marginTop: 6, padding: 12, borderRadius: 8, border: 'none', background: '#10b981', color: '#022c22', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
          >
            {loading ? 'Please wait...' : isRegister ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        <p style={{ marginTop: 18, textAlign: 'center', fontSize: 14, color: '#94a3b8' }}>
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button
            type="button"
            onClick={() => { setIsRegister(!isRegister); setError(''); }}
            style={{ background: 'none', border: 'none', color: '#34d399', fontWeight: 600, cursor: 'pointer', padding: 0 }}
          >
            {isRegister ? 'Sign In' : 'Register'}
          </button>
        </p>
      </div>
    </div>
  );
}


