/** GraceLink admin panel (client-only SPA). Hash routing keeps it a single static page. */
import { useEffect, useState } from 'preact/hooks';
import { can, get, post, setCsrf, type User } from './api';
import { ErrorBox, Field, Text, useAsync } from './ui';
import Dashboard from './Dashboard';
import Connectors from './Connectors';
import HotelApis from './HotelApis';
import ConnectorEditor from './ConnectorEditor';
import Content from './Content';
import OwnBooking from './OwnBooking';
import VisaServices from './VisaServices';
import Settings from './Settings';
import { logoMarkSvg, pauseLogoMarks } from '../lib/logo-mark';
import Logs from './Logs';
import Users from './Users';

function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1) || '/dashboard');
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1) || '/dashboard');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const a = useAsync<void>();
  useEffect(() => { get('/setup').then((r) => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false)); }, []);
  useEffect(() => pauseLogoMarks(), []);
  const submit = (e: Event) => {
    e.preventDefault();
    a.run(async () => {
      if (needsSetup) await post('/setup', { setupToken, email, password });
      const r = await post('/login', { email, password });
      setCsrf(r.csrfToken);
      onLogin(r.user);
    });
  };
  return (
    <div class="login">
      <form class="card" onSubmit={submit}>
        <div class="login-logo">
          <span dangerouslySetInnerHTML={{ __html: logoMarkSvg('blue', 'glm-login') }} />
          <img src="/brand/wordmark-blue-tag.webp" width="480" height="123" alt="GraceLink Travel & Tourism" />
        </div>
        <div class="brand-a">Admin</div>
        <h1>{needsSetup ? 'Create the super admin' : 'Sign in'}</h1>
        {needsSetup && <p class="muted">First run. Enter the SETUP_TOKEN configured on the backend (wrangler secret).</p>}
        {needsSetup && <Field label="Setup token"><Text type="password" value={setupToken} onInput={setSetupToken} /></Field>}
        <Field label="Email"><Text type="email" value={email} onInput={setEmail} autocomplete="username" /></Field>
        <Field label="Password" hint={needsSetup ? 'At least 12 characters' : undefined}><Text type="password" value={password} onInput={setPassword} autocomplete={needsSetup ? 'new-password' : 'current-password'} /></Field>
        <ErrorBox error={a.error} />
        <button class="b primary" disabled={a.busy}>{a.busy ? '…' : needsSetup ? 'Create & sign in' : 'Sign in'}</button>
      </form>
    </div>
  );
}

const NAV: { path: string; label: string; icon: string; min?: 'manager' | 'super_admin' }[] = [
  { path: '/dashboard', label: 'Revenue & analytics', icon: '📈' },
  { path: '/connectors', label: 'API connectors', icon: '🔌' },
  { path: '/hotels', label: 'Hotel APIs', icon: '🏨' },
  { path: '/own', label: 'GraceLink fares', icon: '💬' },
  { path: '/visa', label: 'Visa services', icon: '🛂' },
  { path: '/content', label: 'Content', icon: '📝' },
  { path: '/settings', label: 'Settings', icon: '⚙' },
  { path: '/logs', label: 'Logs', icon: '🧾' },
  { path: '/users', label: 'Users & audit', icon: '👥', min: 'manager' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(false);
  const hash = useHash();
  useEffect(() => {
    get('/me').then((r) => { setCsrf(r.csrfToken); setUser(r.user); }).catch(() => setUser(null)).finally(() => setChecked(true));
    const out = () => setUser(null);
    window.addEventListener('gl:logout', out);
    return () => window.removeEventListener('gl:logout', out);
  }, []);
  useEffect(() => { if (user) pauseLogoMarks(); }, [user]);
  if (!checked) return <div class="login"><p class="muted">Loading…</p></div>;
  if (!user) return <Login onLogin={setUser} />;

  const [, section, id, sub] = hash.split('/');
  let page;
  switch (section) {
    case 'connectors': page = id ? <ConnectorEditor key={id} id={id} user={user} tab={sub} /> : <Connectors user={user} />; break;
    case 'hotels': page = <HotelApis user={user} />; break;
    case 'visa': page = <VisaServices user={user} tab={id} />; break;
    case 'own': page = <OwnBooking user={user} tab={id} />; break;
    case 'content': page = <Content user={user} />; break;
    case 'settings': page = <Settings user={user} />; break;
    case 'logs': page = <Logs />; break;
    case 'users': page = <Users user={user} />; break;
    default: page = <Dashboard />;
  }
  return (
    <div class="shell">
      <aside class="side">
        <div class="brand-a brand-side">
          <span dangerouslySetInnerHTML={{ __html: logoMarkSvg('gold', 'glm-side') }} />
          <img src="/brand/wordmark-gold.webp" width="480" height="90" alt="GraceLink Travel & Tourism" />
        </div>
        <nav>
          {NAV.filter((n) => !n.min || can(user, n.min)).map((n) => (
            <a href={'#' + n.path} class={'/' + (id === 'new-hotels' ? 'hotels' : section) === n.path || (n.path === '/dashboard' && !section) ? 'on' : ''}><span aria-hidden="true">{n.icon}</span> {n.label}</a>
          ))}
        </nav>
        <div class="me">
          <div>{user.email}</div>
          <div class="muted">{user.role.replace('_', ' ')}</div>
          <button class="b ghost sm" onClick={async () => { await post('/logout').catch(() => {}); setUser(null); }}>Sign out</button>
          <a class="muted" href="/" target="_blank" rel="noopener">View site ↗</a>
        </div>
      </aside>
      <main class="main">{page}</main>
    </div>
  );
}
