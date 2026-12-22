import { useEffect, useState } from 'react';
import { useApp } from '../state.tsx';
import { TopNav } from '../components/Nav.tsx';
import { Flag, Icon } from '../components/Art.tsx';
import { SafetyDialog } from '../components/Safety.tsx';
import { FlagDialog } from '../components/FlagMaker.tsx';
import { turnWord } from '../../shared/quick.ts';
import { cultureById, CULTURES } from '../../shared/names.ts';

export function Chronicle() {
  const { api, world } = useApp();
  const [days, setDays] = useState<{ day: number; resolvedAt: number; muster: boolean; headlines: string[] }[]>([]);
  useEffect(() => { api.call<any>('chronicle').then(setDays); }, [world?.day]);
  const top = world?.nations.filter((n) => n.status === 'active').sort((a, b) => b.holdings - a.holdings).slice(0, 8) ?? [];
  return (
    <>
      <TopNav />
      <div className="page">
        <h1 style={{ textAlign: 'center', margin: '0.6rem 0 0.2rem' }}>Chronicle</h1>
        <p className="muted" style={{ textAlign: 'center', fontFamily: 'var(--serif)', fontStyle: 'italic' }}>{world?.name} · {turnWord(world?.setup)} {world?.outcome?.day ?? world?.day ?? '…'}</p>
        <hr className="rule" />
        <div className="infoGrid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '2.5rem' }}>
          <div>
            {days.length === 0 && <p className="muted">The first report will appear after the first {turnWord(world?.setup).toLowerCase()}.</p>}
            {days.map((d) => (
              <article key={d.day} className="chronicle-day">
                <div><div className="d">{turnWord(world?.setup)} {d.day}</div><small className="muted">{new Date(d.resolvedAt).toLocaleDateString()}{d.muster ? ' · Muster' : ''}</small></div>
                <div><h3>{d.headlines[0]}</h3>{d.headlines.slice(1).map((h, i) => <p key={i}>{h}</p>)}</div>
              </article>
            ))}
          </div>
          <aside>
            <div className="card deckle">
              <div className="eyebrow">Largest realms</div>
              {top.map((n, i) => (
                <div key={n.id} className="nationrow">
                  <span className="mono muted">{i + 1}</span><Flag flag={n.flag} width={26} />
                  <span className="grow"><b><a href={`#/nation/${n.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{n.name}</a></b><small>{n.holdings} holdings</small></span>
                </div>
              ))}
              <p className="muted" style={{ fontSize: '0.8rem' }}>Ranked by holdings. Select a nation to see its history.</p>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

export function NationPage({ id }: { id: number }) {
  const { api, map, world, me } = useApp();
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.call('nationPage', { id }).then(setD).catch((e) => setErr(e.message)); }, [id, world?.day]);
  if (err) return <><TopNav /><div className="page"><p>{err}</p></div></>;
  if (!d) return <><TopNav /><div className="page"><p className="muted">Loading…</p></div></>;
  const n = d.nation;
  const hist: { day: number; holdings: number }[] = d.history.filter((h: any) => h.day >= n.foundedDay);
  const max = Math.max(3, ...hist.map((h) => h.holdings));
  const pts = hist.map((h, i) => `${(i / Math.max(1, hist.length - 1)) * 300},${76 - (h.holdings / max) * 70}`).join(' ');
  const c = cultureById(n.culture);
  const co = world?.coalitions.find((x) => x.id === n.coalition);
  return (
    <>
      <TopNav />
      <div className="page">
        <div style={{ display: 'flex', gap: '1.6rem', alignItems: 'center', marginTop: '1rem' }}>
          <div>
            <Flag flag={n.flag} width={150} />
            {me?.nationId === n.id && n.status === 'active' && !world?.outcome && <button className="btn small" style={{ marginTop: 10 }} onClick={() => setEditing(true)}>Change flag</button>}
          </div>
          {reporting && <SafetyDialog subject={{ nation: n }} onClose={() => setReporting(false)} />}
          {editing && <FlagDialog nation={n} onClose={() => setEditing(false)} onSaved={(flag) => setD({ ...d, nation: { ...n, flag } })} />}
          <div>
            <h1 style={{ fontSize: '3rem', margin: '0 0 0.3rem' }}>{n.name}</h1>
            <p className="muted" style={{ margin: '0 0 0.4rem' }}>{c?.name} nation{world?.setup.quick ? '' : `, founded day ${n.foundedDay}`}{n.bot ? ', computer-run' : n.ownerName ? `, led by ${n.ownerName}` : ''}</p>
            {n.motto && <p style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', fontSize: '1.2rem', margin: 0 }}>“{n.motto}”</p>}
            <p className="muted" style={{ margin: '0.4rem 0 0' }}>{n.status !== 'active' ? `This nation is ${n.status}.` : `${n.holdings} holdings · ${n.units} units${co ? ` · member of ${co.name}` : ''}`}</p>
            {me && n.ownerName && !n.bot && n.ownerName !== me.username && <button className="btn small" style={{ marginTop: 10 }} onClick={() => setReporting(true)}>Mute or report</button>}
          </div>
        </div>
        <hr className="rule" />
        <h2>Nation records</h2>
        <p>Capital · {n.capital != null ? map.regions[n.capital].name : 'None'}</p>
        {!!d.former?.length && <p>Former capitals · {d.former.map((r: number) => map.regions[r].name).join(', ')}</p>}
        {d.records && <>
          <div className="recordGrid">{[
            ['Peak territory', d.records.peakLand], ['Largest military', d.records.army],
            ['Holdings taken', d.records.taken], ['Holdings lost', d.records.lost],
            ['Successful attacks', d.records.attacks],
            [`${turnWord(world?.setup)}s survived`, n.status !== 'active' && !d.records.ended ? 'Unknown' : Math.max(0, (d.records.ended ?? (world?.day ?? n.foundedDay) - 1) - n.foundedDay + 1)]
          ].map(([label, value]) => <div key={label}><strong>{value}</strong>{label}</div>)}</div>
          <p className="muted">Records use available reports from day {d.records.since}. Territory peaks track recorded borders. Successful attacks are moves into previously occupied enemy or garrison regions.</p>
        </>}
        <div className="infoGrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
          <div className="card">
            <div className="eyebrow">Holdings over time</div>
            {hist.length > 1 ? (
              <svg className="spark" viewBox="0 0 300 80" preserveAspectRatio="none">
                <polyline points={pts} fill="none" stroke={n.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                <line x1="0" y1="76" x2="300" y2="76" stroke="#16202b" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </svg>
            ) : <p className="muted">Not enough days yet.</p>}
            <p className="muted" style={{ fontSize: '0.8rem', margin: 0 }}>Peak: {max} holdings</p>
          </div>
          <div className="card">
            <div className="eyebrow">Recent conquests and losses</div>
            <ul style={{ paddingLeft: '1.1rem', fontFamily: 'var(--serif)' }}>
              {d.events.slice().reverse().slice(0, 10).map((e: any, i: number) => (
                <li key={i}>{turnWord(world?.setup)} {e.day}: {e.to === n.id ? `took ${map.regions[e.region].name}${e.from ? ` from ${world?.nations.find((x) => x.id === e.from)?.name}` : ' (free city)'}` : `lost ${map.regions[e.region].name} to ${world?.nations.find((x) => x.id === e.to)?.name}`}</li>
              ))}
              {d.events.length === 0 && <li className="muted">Nothing yet.</li>}
            </ul>
          </div>
        </div>
        <h3 style={{ marginTop: '1.5rem' }}>Lands</h3>
        <p style={{ fontFamily: 'var(--serif)' }}>{d.regions.map((r: number) => map.regions[r].name + (map.regions[r].holding ? ' ★' : '')).join(' · ') || 'None'}</p>
      </div>
    </>
  );
}
