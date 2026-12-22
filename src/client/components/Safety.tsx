// Muting and reporting another player. Opened from a chat message, the Nations tab or a nation page.
import { useEffect, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { useApp, type MyState } from '../state.tsx';
import { REASONS, type Reason } from '../../shared/safety.ts';

export interface Subject { nation: { id: number; name: string; ownerName: string | null }; message?: { id: number; body: string } }

export function SafetyButton({ name, onClick }: { name: string; onClick: () => void }) {
  return <button className="safetyBtn" aria-label={`Mute or report ${name}`} title="Mute or report" onClick={onClick}><Ellipsis size={16} aria-hidden /></button>;
}

export function SafetyDialog({ subject, onClose, onMuted }: { subject: Subject; onClose: () => void; onMuted?: () => void }) {
  const { api, toast } = useApp();
  const { nation, message } = subject;
  const dialog = useRef<HTMLDialogElement>(null);
  const [muted, setMuted] = useState<boolean>();
  const [reason, setReason] = useState<Reason | ''>('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const who = nation.ownerName ?? nation.name;
  useEffect(() => {
    dialog.current?.showModal();
    api.call<MyState | null>('myState').then((s) => setMuted(!!s && 'muted' in s && !!s.muted?.includes(nation.id))).catch(() => setMuted(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (method: string, args: any, done: (r: any) => string) => {
    setBusy(true); setErr('');
    try { const r = await api.call(method, args); toast(done(r)); if (method !== 'report') onMuted?.(); dialog.current?.close(); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <dialog className="brief safety" ref={dialog} aria-labelledby="safety-title" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}>
      <h2 id="safety-title">{nation.name}</h2>
      {nation.ownerName && <p className="muted">Led by {nation.ownerName}</p>}
      {message && <blockquote>{message.body}</blockquote>}
      <section>
        <h3>{muted ? 'Muted' : 'Mute'}</h3>
        <p>{muted ? `You don’t see messages from ${who}.` : `Hide everything ${who} writes, in every world. They aren’t told.`}</p>
        <button className="btn" disabled={busy || muted === undefined} onClick={() => act(muted ? 'unmute' : 'mute', { nation: nation.id }, () => (muted ? `${who} unmuted` : `${who} muted`))}>{muted ? 'Unmute' : 'Mute'}</button>
      </section>
      <form onSubmit={(e) => {
        e.preventDefault();
        act('report', { ...(message ? { message: message.id } : { nation: nation.id }), reason, note },
          (r) => (r.upstairs ? 'Report sent to the admins of Dominion' : 'Report sent to the admins'));
      }}>
        <h3>Report {message ? 'this message' : 'this player'}</h3>
        <p>{message ? 'This world’s admins get a copy of the message' : 'This world’s admins see the nation’s name and motto'}, and who reported it. A report about a private world’s own admin goes to Dominion’s admins instead.</p>
        <label>Reason
          <select value={reason} onChange={(e) => setReason(e.target.value as Reason)} required>
            <option value="" disabled>Choose a reason</option>
            {Object.entries(REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label>Anything to add (optional)<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} /></label>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="confirmActions">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Close</button>
          <button className="btn danger" disabled={busy || !reason}>Send report</button>
        </div>
      </form>
    </dialog>
  );
}
