import { useState } from 'react';
import { useApp, go } from '../state.tsx';
import { TopNav } from '../components/Nav.tsx';

const PROVIDER_LABEL = { google: 'Google', discord: 'Discord' } as const;

export function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const { api, refreshMe, toast } = useApp();
  const supa = api.auth;
  const [f, setF] = useState({ username: '', email: '', login: '', password: '' });
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setNote(''); setBusy(true);
    try {
      const r: any = mode === 'signup'
        ? await api.call('signup', { username: f.username, email: f.email, password: f.password })
        : await api.call('login', { login: f.login, password: f.password });
      if (r?.pending) { setNote(`We sent a confirmation link to ${f.email}. Open it to finish signing up.`); return; }
      await refreshMe();
      if (r.me?.needsName) { go('/name'); return; }
      toast(mode === 'signup' ? `Welcome to Terra, ${r.me.username}.` : `Welcome back, ${r.me.username}.`);
      go(api.demo ? '/play' : '/worlds');
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const reset = async () => {
    setErr(''); setNote('');
    if (!f.login.includes('@')) { setErr('Type your email address above first.'); return; }
    try { await supa!.resetPassword(f.login); setNote(`If ${f.login} has an account, a reset link is on its way.`); } catch (x: any) { setErr(x.message); }
  };
  const oauth = async (p: 'google' | 'discord') => { setErr(''); try { await supa!.oauth(p); } catch (x: any) { setErr(x.message); } };
  return (
    <>
      <TopNav />
      <div className="authwrap">
        <form className="card deckle authcard" onSubmit={submit}>
          <div className="tabs">
            <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => go('/signup')}>Sign up</button>
            <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => go('/login')}>Log in</button>
          </div>
          <h2>{mode === 'signup' ? 'Create an account' : 'Log in'}</h2>
          {mode === 'signup' ? (
            <>
              <label htmlFor="u">Username</label><input id="u" autoComplete="username" value={f.username} onChange={set('username')} required />
              <label htmlFor="e">Email</label><input id="e" type="email" autoComplete="email" value={f.email} onChange={set('email')} required />
            </>
          ) : (
            <><label htmlFor="l">{supa ? 'Email' : 'Email or username'}</label><input id="l" type={supa ? 'email' : 'text'} autoComplete={supa ? 'email' : 'username'} value={f.login} onChange={set('login')} required /></>
          )}
          <label htmlFor="p">Password</label>
          <input id="p" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} value={f.password} onChange={set('password')} required />
          {err && <div className="error" role="alert">{err}</div>}
          {note && <p className="notice" role="status">{note}</p>}
          <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1.2rem', alignItems: 'center' }}>
            <button className="btn primary" disabled={busy}>{mode === 'signup' ? 'Create account' : 'Log in'}</button>
            {mode === 'login' && <button type="button" className="btn ghost small" onClick={() => (supa ? reset() : setShowReset(!showReset))}>Forgot password?</button>}
          </div>
          {showReset && !supa && <p className="muted" style={{ fontSize: '0.88rem' }}>Password reset by email needs the hosted version with Supabase. Ask the world admin to help for now.</p>}
          {supa && supa.providers.length > 0 && (
            <>
              <hr className="rule" />
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                {supa.providers.map((p) => (
                  <button key={p} type="button" className="btn ghost" onClick={() => oauth(p)}>Continue with {PROVIDER_LABEL[p]}</button>
                ))}
              </div>
            </>
          )}
          <hr className="rule" />
          <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
            {mode === 'signup' ? <>Your email address is only used to sign you in. See <a href="#/privacy">how Dominion handles your data</a>.</> : 'Create a private world to host friends, or ask a host for an invitation code.'}
          </p>
        </form>
      </div>
    </>
  );
}

/** After a first Google/Discord sign-in, or when the name picked at sign-up was taken. */
export function ChooseName() {
  const { api, me, refreshMe, toast } = useApp();
  const [name, setName] = useState(me?.suggested ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const m: any = await api.call('claimName', { username: name });
      await refreshMe();
      toast(`Welcome to Terra, ${m.username}.`);
      go(api.demo ? '/play' : '/worlds');
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <>
      <TopNav />
      <div className="authwrap">
        <form className="card deckle authcard" onSubmit={submit}>
          <h2>Choose your name</h2>
          <p className="muted">Other rulers see this name beside your nation. 2 to 24 letters, numbers, spaces, dots or dashes.</p>
          <label htmlFor="n">Username</label>
          <input id="n" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          {err && <div className="error" role="alert">{err}</div>}
          <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1.2rem' }}>
            <button className="btn primary" disabled={busy}>Continue</button>
            <button type="button" className="btn ghost small" onClick={async () => { await api.call('logout'); await refreshMe(); go('/'); }}>Log out</button>
          </div>
        </form>
      </div>
    </>
  );
}

/** Where a password-reset email lands. */
export function ResetPassword() {
  const { api, me, toast } = useApp();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api.auth!.updatePassword(pw); toast('Password changed.'); go(me?.nationId ? '/play' : '/'); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  if (!api.auth) { go('/login'); return null; }
  return (
    <>
      <TopNav />
      <div className="authwrap">
        <form className="card deckle authcard" onSubmit={submit}>
          <h2>Set a new password</h2>
          <label htmlFor="np">New password</label>
          <input id="np" type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus />
          {err && <div className="error" role="alert">{err}</div>}
          <div style={{ marginTop: '1.2rem' }}><button className="btn primary" disabled={busy}>Save password</button></div>
        </form>
      </div>
    </>
  );
}
