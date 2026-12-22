import { useEffect, useState } from 'react';
import { useApp, go } from '../state.tsx';
import { TopNav } from '../components/Nav.tsx';

/** Where questions about the site go. */
export const CONTACT = 'https://github.com/ynjg76/diplomacy/issues';

export function Account() {
  const { api, me, refreshMe, toast } = useApp();
  const [muted, setMuted] = useState<{ id: string; username: string }[]>([]);
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const loadMutes = () => api.call('myMutes').then(setMuted).catch(() => {});
  useEffect(() => { if (me && !me.needsName && !me.suspended) loadMutes(); }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (me === undefined) return <TopNav />;
  if (!me) return <><TopNav /><main className="page prose"><h1>Your account</h1><p>Log in to see your account.</p><a className="btn primary" href="#/login">Log in</a></main></>;
  const remove = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api.call('deleteAccount', { confirm });
      sessionStorage.removeItem('dominion.room');
      await refreshMe();
      toast('Your account is deleted');
      go('/');
    } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return <><TopNav /><main className="page prose">
    <h1>Your account</h1>
    <p>{me.username ? <><b>{me.username}</b>, {me.email}</> : me.email}</p>
    {me.suspended && <p className="notice">An admin has suspended this account, so you can’t play or chat. You can still delete it below. <a href={CONTACT}>Ask about the suspension</a>.</p>}
    {!me.needsName && !me.suspended && <section>
      <h2>Muted players</h2>
      {!muted.length ? <p>You haven’t muted anyone. To mute a player, open the menu beside one of their messages or their nation.</p> :
        <ul className="mutedList">{muted.map((p) => <li key={p.id}>{p.username}<button className="btn small" aria-label={`Unmute ${p.username}`} onClick={async () => { try { await api.call('unmute', { user: p.id }); await loadMutes(); toast(`${p.username} unmuted`); } catch (x: any) { toast(x.message); } }}>Unmute</button></li>)}</ul>}
    </section>}
    <section>
      <h2>Delete your account</h2>
      <p>This erases your login, email, name, messages and reports. It can’t be undone.</p>
      <ul>
        <li>Your nations stay on the map under their names, led by the computer.</li>
        <li>Private worlds you host pass to another player. If nobody else is in one, it’s deleted.</li>
        <li>Backups keep a copy for up to 30 days. <a href="#/privacy">How Dominion handles your data</a></li>
      </ul>
      <form onSubmit={remove}>
        <label>Type “delete” to confirm<input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoCapitalize="none" /></label>
        {err && <div className="error" role="alert">{err}</div>}
        <button className="btn danger" disabled={busy || confirm.trim().toLowerCase() !== 'delete'}>Delete my account</button>
      </form>
    </section>
  </main></>;
}

export function Suspended() {
  return <><TopNav /><main className="page prose">
    <h1>Account suspended</h1>
    <p>An admin has suspended your account, so you can’t play or chat in any world. You can <a href={CONTACT}>ask about the suspension</a> or <a href="#/account">delete your account</a>.</p>
  </main></>;
}

export function Privacy() {
  const { api } = useApp();
  return <><TopNav /><main className="page prose">
    <h1>Privacy</h1>
    <p className="muted">Last changed on 22 December 2026</p>
    {api.demo && <p className="notice">You’re using the offline demo. Everything stays in this browser and nothing is sent anywhere. The rest of this page is about the online game.</p>}
    <p>Dominion keeps what it needs to run the game. It has no ads and no trackers, and your data isn’t sold.</p>
    <h2>What is stored</h2>
    <ul>
      <li><b>Your login:</b> your email address and a scrambled (hashed) password. If you sign in with Google or Discord, their ID for you and the basic profile they share.</li>
      <li><b>Your game:</b> the name you picked, your nations, orders, coalitions, map notes and the worlds you joined.</li>
      <li><b>What you write:</b> chat messages, including private ones, and any reports you send.</li>
      <li><b>Connection records:</b> your IP address and browser type, logged by the companies that host the game to keep it secure.</li>
      <li><b>In your browser:</b> your login session and settings such as sound and dark mode. Dominion uses no advertising or tracking cookies.</li>
    </ul>
    <h2>Who can see it</h2>
    <ul>
      <li>Everyone can see your name, your nations and their battle history. Players in a world can read its world and continent chat.</li>
      <li>Private messages show only to the two nations, and coalition chat only to its members. The game doesn’t show them to admins unless someone in the conversation reports one. Then admins get a copy of that message.</li>
      <li>Admins see who sent a report. The person reported isn’t told.</li>
      <li>Other players never see your email address.</li>
      <li>The people who run Dominion can reach the database to fix problems, and it includes private messages. Don’t share secrets in the game.</li>
    </ul>
    <h2>Where it is kept</h2>
    <p><a href="https://supabase.com/privacy">Supabase</a> stores the logins and the game in the United States. <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub</a> serves this website and may hold an encrypted copy of the backups.</p>
    <h2>How long it is kept</h2>
    <ul>
      <li>Your account and messages stay until you delete your account. Deleting a private world erases everything in it.</li>
      <li>Reports are erased 90 days after an admin closes them, or when either player deletes their account.</li>
      <li>Backups are made daily and erased after 14 days. Deleted data is gone from every copy within 30 days.</li>
    </ul>
    <h2>Your choices</h2>
    <p>You can delete your account at any time from <a href="#/account">your account page</a>. To get a copy of your data, correct it or ask a question, <a href={CONTACT}>open an issue on GitHub</a>. Issues are public, so leave out personal details.</p>
    <h2>Children</h2>
    <p>Dominion isn’t meant for children under 13. If you think a child has an account, tell us and we’ll delete it.</p>
  </main></>;
}
