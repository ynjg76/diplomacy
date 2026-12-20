import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { TopNav } from '../components/Nav';

type Room = { id: string; name: string; invite?: string; members: number; day: number };

export function Worlds() {
  const { api, me, toast } = useApp();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState('');
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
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
  async function submit(method: string, value: string) {
    setBusy(true);
    try {
      const {id} = await api.call(method, method === 'createWorld' ? {name:value} : {invite:value.trim()});
      enter(id, method === 'createWorld' ? '/worlds' : '/found');
    } catch(e: any) { setError(e.message); setBusy(false); }
  }
  return <><TopNav/><main className="directory">
    <h1>Your worlds</h1>
    {!me ? <div className="signedOut"><h2>Play with friends</h2><p>Join Terra, host a private world or enter an invitation code after signing in.</p><a className="btn primary" href="#/login">Log in</a> <a className="btn" href="#/signup">Create an account</a></div> : <>
      <p>Each world has its own nations, messages and clock. You can rule one nation in each.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="roomLayout"><section><h2>Games</h2>{[{id:'',name:'Terra',members:0,day:0,invite:''}, ...rooms].map(r =>
        <article key={r.id}>
          <div><h3>{r.name}</h3>
          {r.id ? 'Day '+r.day+' · '+r.members+' joined' : 'Public world'}
          {r.invite && <details open={r.id === sessionStorage.getItem('dominion.room')}>
            <summary>Invite players</summary>
            <p>Share this code privately. Anyone with it can join.</p>
            <input aria-label="Invitation code" readOnly onFocus={e=>e.target.select()} value={r.invite}/>
            <button className="btn small" onClick={async()=>{try {await navigator.clipboard.writeText(r.invite!); toast('Code copied');} catch {toast('Select the code and copy it manually.');}}}>Copy code</button>
          </details>}</div>
          <button className="btn primary" onClick={()=>enter(r.id)}>Enter</button>
        </article>)}
      </section><aside>{available && !api.demo && ['Create a world','Join by code'].map((label,i)=>
        <form key={label} onSubmit={e=>{e.preventDefault(); submit(i?'joinWorld':'createWorld',String(new FormData(e.currentTarget).get('value')));}}>
          <label>{label}<input name="value" required maxLength={48} placeholder={i?'Invitation code':'Private world name'}/></label>
          <button disabled={busy} className="btn">{i?'Join':'Create'}</button>
        </form>)}</aside></div>
    </>}
  </main></>;
}
