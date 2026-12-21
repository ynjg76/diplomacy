import { objective, type Outcome } from '../../shared/campaign';
import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { TopNav } from '../components/Nav';
import { EraBriefing, WorldSetupForm } from '../components/WorldSetup';
import { eraById } from '../../shared/eras';
import { COMPLEXITY, SIZES, type WorldSetup } from '../../shared/setup';

type Room = { outcome?: Outcome; id: string; name: string; invite?: string; members: number; day: number; setup?: WorldSetup };
const describe = (s?: WorldSetup) => s ? `${eraById(s.era).name} · ${s.map === 'terra' ? 'Terra' : SIZES[s.size].label + ' random map'} · ${COMPLEXITY[s.complexity].label}` : '';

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
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (me && !api.demo) api.call<Room[]>('listWorlds').then(list => {
      setRooms(list);
      setAvailable(true);
    }).catch(e => setError(e.message === 'Unknown action.' ? 'Private worlds are awaiting the server update. You can still enter Terra.' : e.message));
  }, [me, api]);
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
      enter(id, method === 'createWorld' ? '/worlds' : '/found');
    } catch(e: any) { setError(e.message); setBusy(false); }
  }
  return <><TopNav/><main className="directory">
    <h1>Your worlds</h1>
    {!me ? <div className="signedOut"><h2>Play with friends</h2>{invite && <p>Your invitation is ready. Sign in to join.</p>}<p>Join Terra, host a private world or enter an invitation code after signing in.</p><a className="btn primary" href="#/login">Log in</a> <a className="btn" href="#/signup">Create an account</a></div> : <>
      <p>Each world has its own nations, messages and clock. You can rule one nation in each.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {creating ? <WorldSetupForm busy={busy} onCancel={() => setCreating(false)} onCreate={(name, setup) => submit('createWorld', name, setup)} /> :
      <div className="roomLayout"><section><h2>Games</h2>{[{id:'',name:'Terra',members:0,day:0,invite:''}, ...rooms].map(r =>
        <article key={r.id}>
          <div><h3>{r.name}</h3>
          {r.id ? 'Day '+r.day+' · '+r.members+' joined' : 'Public world · Medieval · Terra'}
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
          <button className="btn primary" onClick={()=>enter(r.id, r.outcome ? "/play" : "/found")}>{r.outcome ? "Results" : "Enter"}</button>
        </article>)}
      </section><aside>{available && !api.demo && <>
        <div className="createCard">
          <h3>Host a private world</h3>
          <p>Pick an era from Classical to the Cold War, a random or classic map, its size and how complex the rules are.</p>
          <button className="btn primary" onClick={() => setCreating(true)}>Create a world</button>
        </div>
        <form onSubmit={e=>{e.preventDefault(); submit('joinWorld',String(new FormData(e.currentTarget).get('value')));}}>
          <label>Join by code<input value={invite} onChange={e=>setInvite(e.target.value)} name="value" required maxLength={48} placeholder="Invitation code"/></label>
          <button disabled={busy} className="btn">Join</button>
        </form></>}</aside></div>}
    </>}
  </main></>;
}
