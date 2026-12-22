import { objective, type Outcome } from '../../shared/campaign';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { TopNav } from '../components/Nav';
import { EraBriefing, WorldSetupForm } from '../components/WorldSetup';
import { QuickSetupForm } from '../components/QuickGame';
import { duration, turnWord } from '../../shared/quick';
import { eraById } from '../../shared/eras';
import { COMPLEXITY, SIZES, type WorldSetup } from '../../shared/setup';

type Room = { outcome?: Outcome; waiting?: boolean; id: string; name: string; host?: boolean; invite?: string; members: number; day: number; setup?: WorldSetup };
const describe = (s?: WorldSetup) => s ? `${s.quick ? `Quick game, a turn every ${duration(s.quick.minutes)} · ` : ''}${eraById(s.era).name} · ${s.map === 'terra' ? 'Terra' : SIZES[s.size].label + ' random map'} · ${COMPLEXITY[s.complexity].label}` : '';

export function Worlds() {
  const { api, me, toast } = useApp();
  const [invite, setInvite] = useState(() => new URLSearchParams(location.hash.split('?')[1]).get('invite') ?? sessionStorage.getItem('pendingInvite') ?? '');
  useEffect(() => {
    if (location.hash.includes('?invite=')) {
      sessionStorage.setItem('pendingInvite', invite);
      history.replaceState(null, '', '#/worlds');
    }
  }, []);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState('');
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<'world' | 'quick' | null>(() => location.hash.startsWith('#/quick') && !api.demo ? 'quick' : null);
  useEffect(() => {
    if (me && !api.demo) api.call<Room[]>('listWorlds').then(list => {
      setRooms(list);
      setAvailable(true);
    }).catch(e => setError(e.message === 'Unknown action.' ? 'Private worlds are awaiting the server update. You can still enter Terra.' : e.message));
  }, [me, api]);
  const [doomed, setDoomed] = useState<Room>();
  const confirmDelete = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (doomed) confirmDelete.current?.showModal(); }, [doomed]);
  async function remove(room: Room) {
    setBusy(true);
    try {
      await api.call('deleteWorld', { world: room.id });
      // this tab was playing the deleted world: start again from Terra
      if (sessionStorage.getItem('dominion.room') === room.id) {
        sessionStorage.removeItem('dominion.room');
        location.reload();
        return;
      }
      setRooms(list => list.filter(r => r.id !== room.id));
      toast(`${room.name} deleted`);
    } catch (e: any) { toast(e.message); }
    confirmDelete.current?.close();
    setBusy(false);
  }
  function enter(id: string, route = '/found') {
    sessionStorage.setItem('dominion.room', id);
    location.hash = route;
    location.reload();
  }
  async function submit(method: string, value: string, setup?: WorldSetup) {
    setBusy(true);
    try {
      const {id} = await api.call(method, method === 'createWorld' ? {name:value, setup} : {invite:value.trim()});
      if (method === 'joinWorld') sessionStorage.removeItem('pendingInvite');
      enter(id, method === 'createWorld' && !setup?.quick ? '/worlds' : '/found');
    } catch(e: any) { setError(e.message); setBusy(false); }
  }
  return <><TopNav/><main className="directory">
    <h1>Your worlds</h1>
    {!me ? <div className="signedOut"><h2>Play with friends</h2>{invite && <p>Your invitation is ready. Sign in to join.</p>}<p>Join Terra, host a private world or enter an invitation code after signing in.</p><a className="btn primary" href="#/login">Log in</a> <a className="btn" href="#/signup">Create an account</a></div> : <>
      <p>Each world has its own nations, messages and clock. You can rule one nation in each.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {creating === 'quick' ? <QuickSetupForm busy={busy} onCancel={() => { setCreating(null); history.replaceState(null, '', '#/worlds'); }} onCreate={(name, setup) => submit('createWorld', name, setup)} /> :
      creating ? <WorldSetupForm busy={busy} onCancel={() => setCreating(null)} onCreate={(name, setup) => submit('createWorld', name, setup)} /> :
      <div className="roomLayout"><section><h2>Games</h2>{[{id:'',name:'Terra',members:0,day:0} as Room, ...rooms].map(r =>
        <article key={r.id}>
          <div><h3>{r.name}</h3>
          {r.id ? (r.waiting ? 'In the lobby' : turnWord(r.setup)+' '+r.day)+' · '+r.members+' joined' : 'Public world · Medieval · Terra'}
          {r.setup && <small className="roomSetup">{describe(r.setup)} · {objective(r.setup)}</small>}
          {r.setup && <details><summary>Era briefing</summary><EraBriefing era={r.setup.era} complexity={r.setup.complexity} /></details>}
          {r.outcome && <p>{r.outcome.headline}</p>}
          {r.invite && <details open={r.id === sessionStorage.getItem('dominion.room')}>
            <summary>Invite players</summary>
            <p>Share this code privately. Anyone with it can join.</p>
            <input aria-label="Invitation code" readOnly onFocus={e=>e.target.select()} value={r.invite}/>
            <button className="btn small" onClick={async()=>{try {await navigator.clipboard.writeText(r.invite!); toast('Code copied');} catch {toast('Select the code and copy it manually.');}}}>Copy code</button>
            <button className="btn small" onClick={async () => {
              const link = new URL(location.pathname, location.origin);
              link.hash = '/worlds?invite=' + encodeURIComponent(r.invite!);
              try { await navigator.clipboard.writeText(link.href); toast('Invitation link copied'); }
              catch { window.prompt('Copy this private invitation link', link.href); }
            }}>Copy invitation link</button>
          </details>}</div>
          {r.host && <button className="btn" aria-label={`Delete ${r.name}`} onClick={() => setDoomed(r)}>Delete</button>}
          <button className="btn primary" onClick={()=>enter(r.id, r.outcome ? "/play" : "/found")}>{r.outcome ? "Results" : r.waiting ? "Lobby" : "Enter"}</button>
        </article>)}
      </section><aside>{available && !api.demo && <>
        <div className="createCard quickCard">
          <h3>Start a quick game</h3>
          <p>A short match with friends. You set the time between turns and how it ends, and it starts once everyone has joined.</p>
          <button className="btn primary" onClick={() => setCreating('quick')}>Set up a quick game</button>
        </div>
        <div className="createCard">
          <h3>Host a private world</h3>
          <p>Pick an era from Classical to the Cold War, a random or classic map, its size and how complex the rules are.</p>
          <button className="btn primary" onClick={() => setCreating('world')}>Create a world</button>
        </div>
        <form onSubmit={e=>{e.preventDefault(); submit('joinWorld',String(new FormData(e.currentTarget).get('value')));}}>
          <label>Join by code<input value={invite} onChange={e=>setInvite(e.target.value)} name="value" required maxLength={48} placeholder="Invitation code"/></label>
          <button disabled={busy} className="btn">Join</button>
        </form></>}</aside></div>}
      <dialog className="brief" ref={confirmDelete} aria-labelledby="delete-world" onClose={() => setDoomed(undefined)}>
        {doomed && <>
          <h2 id="delete-world">Delete {doomed.name}?</h2>
          <p>Its nations, messages and history will be erased{doomed.members > 2 ? ` for all ${doomed.members} players` : doomed.members === 2 ? ' for both players' : ''}. This can’t be undone.</p>
          <div className="confirmActions">
            <button className="btn" autoFocus disabled={busy} onClick={() => confirmDelete.current?.close()}>Keep world</button>
            <button className="btn danger" disabled={busy} onClick={() => remove(doomed)}>Delete world</button>
          </div>
        </>}
      </dialog>
    </>}
  </main></>;
}
