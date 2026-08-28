import { useState } from 'react';
import { getClient } from './graphqlClient';
import Dashboard from './Dashboard';

interface AuthUser {
  token: string;
  name: string;
  role: string;
}

function App() {
  const [auth, setAuth] = useState<AuthUser | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const client = getClient();
      const query = `
        mutation Login($email: String!, $password: String!) {
          login(email: $email, password: $password) {
            token
            user { name role }
          }
        }
      `;
      const data: any = await client.request(query, { email, password });
      setAuth({ token: data.login.token, name: data.login.user.name, role: data.login.user.role });
    } catch (err: any) {
      setError(err?.response?.errors?.[0]?.message || 'Login failed');
    }
  }

  if (auth) {
    return <Dashboard auth={auth} onLogout={() => setAuth(null)} />;
  }

  return (
    <div style={{ maxWidth: 400, margin: '80px auto', fontFamily: 'sans-serif' }}>
      <h2>Support Ticket Tracker</h2>
      <form onSubmit={handleLogin}>
        <input placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} style={{ display: 'block', width: '100%', marginBottom: 10, padding: 8 }} />
        <input placeholder="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} style={{ display: 'block', width: '100%', marginBottom: 10, padding: 8 }} />
        <button type="submit" style={{ width: '100%', padding: 10 }}>Login</button>
      </form>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      <p style={{ fontSize: 12, color: '#666' }}>Try: reporter@example.com or agent@example.com / password123</p>
    </div>
  );
}

export default App;