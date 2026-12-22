// The part of Admin tools that deals with people: reports, chat blocks, and removing players.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state.tsx';
import { REASONS, type PlayerReport } from '../../shared/safety.ts';

export type Player = { id: string; username: string; isAdmin: boolean; moderates: boolean; nation: string | null; silencedUntil: number };
type Report = PlayerReport & { byName: string; againstName: string; earlier: number; shown: boolean };
type Run = (method: string, args: any, done: (r: any) => string) => Promise<void>;

const place = (channel: string) => channel === 'world' ? 'world chat' : channel.startsWith('dm:') ? 'a private message' : channel.startsWith('co:') ? 'coalition chat' : 'continent chat';
const when = (at: number) => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export function AdminPlayers({ busy, run }: { busy: boolean; run: Run }) {
  const { api, me, toast } = useApp();
  const inRoom = !api.demo && !!sessionStorage.getItem('dominion.room');
  const [{ players, removed }, setPeople] = useState<{ players: Player[]; removed: { id: string; username: string }[] }>({ players: [], removed: [] });
  const [reports, setReports] = useState<Report[]>([]);
  const [target, setTarget] = useState<{ id: string; username: string; nation: string | null; escalated?: boolean }>();
  const [rename, setRename] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const load = () => Promise.all([api.call<Report[]>('adminReports').then(setReports), api.call('adminPlayers').then(setPeople)]).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (target) { setRename(false); dialog.current?.showModal(); } }, [target]);
  const act: Run = async (method, args, done) => { await run(method, args, done); await load(); };
  const kick = inRoom ? 'Remove' : 'Suspend';
  const blockChat = (p: { id: string; username: string }, hours: number) => act('adminSilence', { user: p.id, hours }, () => (hours ? `${p.username} can’t write until the block ends` : `${p.username} can write again`));
  const chatSelect = (p: Player) => (
    <select value="" disabled={busy} aria-label={`Chat access for ${p.username}`} onChange={(e) => blockChat(p, Number(e.target.value))}>
      <option value="" disabled>{p.silencedUntil ? 'Chat blocked' : 'Block chat…'}</option>
      {!!p.silencedUntil && <option value={0}>Unblock now</option>}
      <option value={24}>For 1 day</option><option value={168}>For 7 days</option><option value={720}>For 30 days</option>
    </select>
  );
  return <>
    <section>
      <h4>Reports{reports.length > 0 && ` (${reports.length})`}</h4>
      {!reports.length && <p className="muted">No reports waiting.</p>}
      {reports.map((r) => {
        const p = r.world === undefined ? players.find((x) => x.id === r.against) : undefined;
        const canSuspend = p ? !p.moderates : r.world !== undefined && players.some((x) => x.id === r.against && !x.isAdmin);
        return (
          <article key={r.id} className="report">
            <b>{REASONS[r.reason]}</b>
            <p>{r.againstName}, leading {r.nation.name}{r.world !== undefined && `, an admin of the private world “${r.world}”`}{r.earlier > 0 && `. ${r.earlier} earlier ${r.earlier === 1 ? 'report' : 'reports'}`}</p>
            {r.message && <blockquote>{r.message.body}<small>In {place(r.message.channel)}, {when(r.message.at)}</small></blockquote>}
            {!r.message && r.nation.motto && <blockquote>{r.nation.motto}<small>Motto</small></blockquote>}
            {r.note && <p>“{r.note}”</p>}
            <p className="muted">Reported by {r.byName}, {when(r.at)}</p>
            <div className="admin-row">
              {r.shown && <button className="btn small" disabled={busy} onClick={() => act('adminRemoveMessage', { id: r.message!.id }, () => 'Message removed')}>Remove message</button>}
              {p && !p.moderates && chatSelect(p)}
              {canSuspend && <button className="btn small" disabled={busy} onClick={() => setTarget({ id: r.against, username: r.againstName, nation: p?.nation ?? null, escalated: r.world !== undefined })}>{kick} player</button>}
              <button className="btn small ghost" disabled={busy} onClick={() => act('adminCloseReport', { id: r.id }, () => 'Report closed')}>Close report</button>
            </div>
          </article>
        );
      })}
    </section>
    <section>
      <h4>Players</h4>
      <ul className="admin-players">
        {players.map((p) => (
          <li key={p.id}>
            <span><b>{p.username}</b>{p.nation ? ` · ${p.nation}` : ''}{p.isAdmin ? ' · admin' : p.moderates && inRoom ? ' · host' : ''}{p.silencedUntil ? ` · chat blocked until ${when(p.silencedUntil)}` : ''}</span>
            {p.id !== me?.id && <div className="admin-row">
              {me?.isAdmin && <button className="btn small ghost" disabled={busy} onClick={() => act('adminSetAdmin', { user: p.id, admin: !p.isAdmin }, () => (p.isAdmin ? `${p.username} is no longer an admin.` : `${p.username} is now an admin.`))}>{p.isAdmin ? 'Remove admin' : 'Make admin'}</button>}
              {!p.moderates && <>{chatSelect(p)}<button className="btn small ghost" disabled={busy} onClick={() => setTarget(p)}>{kick}…</button></>}
            </div>}
          </li>
        ))}
        {removed.map((p) => (
          <li key={p.id}><span><b>{p.username}</b> · {inRoom ? 'removed' : 'suspended'}</span>
            <button className="btn small ghost" disabled={busy} onClick={() => act('adminLetBack', { user: p.id }, () => (inRoom ? `${p.username} can join again with the invitation code` : `${p.username} can play again`))}>{inRoom ? 'Let back in' : 'Lift suspension'}</button></li>
        ))}
      </ul>
    </section>
    <dialog className="brief" ref={dialog} aria-labelledby="kick-title" onClose={() => setTarget(undefined)} onKeyDown={(e) => e.stopPropagation()}>
      {target && <>
        <h2 id="kick-title">{kick} {target.username}?</h2>
        <p>{inRoom ? 'They leave this world and can’t come back with the invitation code.' : 'They can’t play or chat in any world, public or private. They can still sign in to delete their account.'}</p>
        <p>{target.nation ? `The computer takes over ${target.nation}, so its cities and units stay on the map. ` : ''}You can let them back in later, but they won’t get {target.nation ? 'the nation' : 'a nation'} back.</p>
        {target.nation && <label className="admin-check"><input type="checkbox" checked={rename} onChange={(e) => setRename(e.target.checked)} />Also replace the nation’s name, motto and flag</label>}
        <div className="confirmActions">
          <button className="btn" autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn danger" disabled={busy} onClick={async () => { await act('adminKick', { user: target.id, rename }, () => `${target.username} ${inRoom ? 'removed' : 'suspended'}`); dialog.current?.close(); }}>{kick} player</button>
        </div>
      </>}
    </dialog>
  </>;
}
