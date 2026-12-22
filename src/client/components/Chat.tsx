import { sound } from './Campaign';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state.tsx';
import { Flag, Icon } from './Art.tsx';
import { SafetyButton, SafetyDialog, type Subject } from './Safety.tsx';

type Channel = { id: string; label: string; kind: string; unread: number };
type Msg = { id: number; channel: string; from: number; body: string; at: number };

// The timer and a send can both ask for the same new messages; keep each one once.
const append = (have: Msg[], more: Msg[]) => [...have, ...more.filter((m) => !have.some((x) => x.id === m.id))].slice(-200);

export function Chat({ myId, muted, openDm, onOpened, onMuted }: { myId: number; muted: number[]; openDm: number | null; onOpened: () => void; onMuted: () => void }) {
  const { api, world } = useApp();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [current, setCurrent] = useState('world');
  const [dmTo, setDmTo] = useState<number | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [subject, setSubject] = useState<Subject>();
  const mutedKey = muted.join();
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const nation = (id: number) => world?.nations.find((n) => n.id === id);

  const prevUnread = useRef<number | null>(null);
  const loadChannels = () => api.call<Channel[]>('channels').then(list => {
    const unread = list.filter(c => c.id !== current && ['dm','coalition'].includes(c.kind)).reduce((sum,c) => sum + c.unread, 0);
    if (prevUnread.current !== null && unread > prevUnread.current) sound('message');
    prevUnread.current = unread;
    setChannels(list);
  }).catch(() => {});
  useEffect(() => { loadChannels(); const i = setInterval(loadChannels, 8000); return () => clearInterval(i); }, [current, mutedKey]);
  useEffect(() => {
    if (openDm === null) return;
    const id = `dm:${Math.min(myId, openDm)}-${Math.max(myId, openDm)}`;
    setCurrent(id); setDmTo(openDm); onOpened();
  }, [openDm]);
  useEffect(() => {
    setMsgs([]); last.current = 0;
    let alive = true;
    const pull = async () => {
      try {
        const m = await api.call<Msg[]>('messages', { channel: current, after: last.current });
        if (!alive || !m.length) return;
        if (last.current && m.some(x => x.from && x.from !== myId)) sound('message');
        last.current = m[m.length - 1].id;
        setMsgs((x) => append(x, m));
        setTimeout(() => box.current?.scrollTo({ top: box.current.scrollHeight }), 10);
        loadChannels();
      } catch { /* channel may not exist yet */ }
    };
    pull();
    const i = setInterval(pull, 4000);
    return () => { alive = false; clearInterval(i); };
  }, [current, mutedKey]);
  const send = async () => {
    if (!text.trim()) return;
    setErr('');
    try {
      const isNewDm = current.startsWith('dm:') && dmTo !== null;
      await api.call('send', isNewDm ? { to: dmTo, body: text } : { channel: current, body: text });
      setText('');
      const m = await api.call<Msg[]>('messages', { channel: current, after: last.current });
      if (m.length) { last.current = m[m.length - 1].id; setMsgs((x) => append(x, m)); }
      setTimeout(() => box.current?.scrollTo({ top: box.current.scrollHeight }), 10);
      loadChannels();
    } catch (x: any) { setErr(x.message); }
  };
  const list = [...channels];
  if (current.startsWith('dm:') && !list.some((c) => c.id === current) && dmTo !== null) list.push({ id: current, label: nation(dmTo)?.name ?? 'Direct', kind: 'dm', unread: 0 });
  return (
    <div className="chat">
      <div className="channels">
        {list.map((c) => (
          <button key={c.id} className={c.id === current ? 'on' : ''} onClick={() => { setCurrent(c.id); if (c.kind === 'dm') setDmTo(Number(c.id.slice(3).split('-').find((x) => Number(x) !== myId))); }}>
            <span style={{ display: 'inline-flex', verticalAlign: '-2px', marginRight: 3 }}>{c.kind === 'dm' ? <Icon name="chat" size={13} /> : c.kind === 'coalition' ? <Icon name="flag" size={13} /> : <Icon name="globe" size={13} />}</span>{c.label}{c.unread > 0 && <span className="badge">{c.unread}</span>}
          </button>
        ))}
      </div>
      <div className="msgs" role="log" aria-label="Conversation" ref={box}>
        {msgs.length === 0 && <div className="quiet">
          <h3>{current.startsWith('dm:') ? 'Private message' : 'Start the conversation'}</h3>
          <p>{current.startsWith('dm:') ? 'Only you and the other nation can see this thread.' : 'Introduce your nation or propose an alliance.'}</p>
        </div>}
        {msgs.map((m) => {
          if (m.from === 0) return <div key={m.id} className="msg sys">{m.body}</div>;
          const n = nation(m.from);
          return (
            <div key={m.id} className={m.from===myId?"msg mine":"msg"}>
              <div className="who">{n && <Flag flag={n.flag} width={18} />}<span className="sender">{n?.name ?? 'Unknown'}</span>{m.from === myId && <small className="muted">(you)</small>}
                <time>{new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                {n && !n.bot && m.from !== myId && <SafetyButton name={n.name} onClick={() => setSubject({ nation: n, message: m })} />}</div>
              <div>{m.body}</div>
            </div>
          );
        })}
      </div>
      {err && <div className="error">{err}</div>}
      {subject && <SafetyDialog subject={subject} onClose={() => setSubject(undefined)} onMuted={onMuted} />}
      <div className="composer">
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={"Message " + (list.find(c=>c.id===current)?.label ?? "channel")} maxLength={800}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Message" />
        <button className="btn small primary" disabled={!text.trim()} onClick={send}>Send</button>
      </div>
    </div>
  );
}
