import { useEffect, useState, type ReactNode } from 'react';
import { objective } from '../../shared/campaign';
import { useApp, type MyState, type WorldView } from '../state.tsx';
import { Flag, Icon } from './Art.tsx';
import { UnitToken } from './Piece.tsx';
import { SafetyButton, SafetyDialog, type Subject } from './Safety.tsx';
import { adjudicate, type Order, type Unit } from '../../shared/engine.ts';
import type { DayReport, Standing } from '../../shared/game.ts';
import { adjacentFor } from '../../shared/mapgen.ts';
import { orderWarnings, plannedStrength } from '../../shared/rules.ts';
import { rulesFor, setupOf } from '../../shared/setup.ts';
import { basicUnit, eraById, roster, specOf } from '../../shared/eras.ts';
import { turnWord } from '../../shared/quick.ts';
import { cultureById } from '../../shared/names.ts';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function OrdersTab({ my, units, orders, selected, world, actions, onSelect, onHoldAll, onClear, onStanding }: {
  my: MyState; units: Unit[]; orders: Map<number, Order>; selected: number | null; world: WorldView;
  actions: ReactNode;
  onSelect: (r: number) => void; onHoldAll: () => void; onClear: (r: number) => void; onStanding: (s: Standing) => void;
}) {
  const { map } = useApp();
  const n = my.nation!;
  const standing = my.standing as Standing;
  const setup = setupOf(world);
  const era = eraById(setup.era);
  const buildable = roster(era, setup.complexity);
  const rules = rulesFor(setup, map, world);
  const name = (r: number) => map.regions[r].name;
  const text = (o: Order | undefined) => {
    if (!o) return 'No order yet (will hold)';
    switch (o.kind) {
      case 'hold': return 'Holds';
      case 'move': return `Moves to ${name(o.to)}`;
      case 'support': return o.to === undefined ? `Supports ${name(o.target)} holding` : `Supports ${name(o.target)} into ${name(o.to)}`;
      case 'convoy': return `Convoys ${name(o.target)} to ${name(o.to)}`;
    }
  };
  const sel = units.find((u) => u.region === selected);
  const retreatOpts = sel ? map.regions[sel.region].adj.filter((r) => adjacentFor(map, sel.region, r, sel.type) && (!rules.canEnter || rules.canEnter(sel, r))) : [];
  const freeHomes = n.home.filter((h) => world.owner[h] === n.id);
  const balance = my.musterBalance ?? 0;
  const done = units.filter((u) => orders.has(u.region)).length;
  const event = world.weather;
  const frozen = new Set(event?.day === world.day ? event.regions : []);
  const plan = [...orders.values()].filter(o => !frozen.has(o.unit));
  const simulation = adjudicate(map, world.units.map(u => ({...u})), plan, rules);
  function preview(o: Order, unit: Unit) {
    if (frozen.has(o.unit)) return 'Forced hold this turn due to ' + event?.kind + '.';
    const result = simulation.results.find(r => r.order.unit === o.unit);
    if (o.kind === 'move') {
      const strength = plannedStrength(unit, o.to, units, plan, rules);
      return 'Planned strength ' + strength + (result?.success && result.order.kind === "move" ? ' · Advances if others hold. A rival move or cut support could stop it.' : ' · Blocked if others hold. Check support and the route.');
    }
    if (o.kind === 'hold') return 'Defends here. An attacker must beat your defence to force a retreat.';
    if (o.kind === 'support') return `Adds ${rules.supportWeight?.(unit, o.to ?? o.target, o.to !== undefined) ?? 1} strength if the orders match. An attack here can cut support.`;
    return 'The passenger needs a matching move. Losing a fleet can break the route.';
  }
  const warnings = orderWarnings(map, n.id, world.units, new Map(plan.map(o => [o.unit, o])), rules);
  return (
    <div className="orders-panel">
      <header className="op-head">
        <h3>Orders for {turnWord(setup).toLowerCase()} {world.day}</h3>
        <small>{units.length === 0 ? 'No units on the board' : done === units.length ? 'Every unit has an order' : 'Units with orders'}
          {units.length > 0 && <span>{done} / {units.length}</span>}
        </small>
      </header>
      {units.length > 0 && <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={units.length} aria-valuenow={done} aria-label="Units with orders"><span style={{ width: `${(done / units.length) * 100}%` }} /></div>}
      {actions}
      {event && <p className="forecast">{event.kind} · Day {event.day}<br/>Units starting in {event.regions.map(name).join(', ')} must hold that turn.</p>}
      {done > 0 && <p className="muted">Previews assume other nations hold. Their orders are secret.</p>}
      <ul className="olist">
        {units.map((u) => {
          const o = orders.get(u.region);
          return (
            <li key={u.region}>
              <button className={`ocard ${selected === u.region ? 'on' : ''} ${o ? 'set' : ''}`} onClick={() => onSelect(u.region)} aria-pressed={selected === u.region}>
                <UnitToken era={era.id} unit={specOf(era, u)} color={n.color} size={42} />
                <span className="body">
                  <b>{specOf(era, u).name} in {name(u.region)}</b>
                  <span className={`ord ord-${o?.kind ?? 'none'}`} key={text(o)}>{o ? <><Icon name={o.kind} size={14} />{text(o)}</> : <span className="muted">No order yet, will hold</span>}</span>
                  {o && <span className="outcome">{preview(o, u)}</span>}
                  {warnings.has(u.region) && <span className="owarn" role="note">{warnings.get(u.region)}</span>}
                </span>
                {!o && <Icon name="chev-right" size={16}/>}
              </button>
              {o && <button className="clear" onClick={() => onClear(u.region)} aria-label={`Clear the order for ${name(u.region)}`} title="Clear order"><Icon name="x" size={14} /></button>}
            </li>
          );
        })}
      </ul>
      {units.length > 0 && done < units.length && <button className="btn small ghost holdrest" onClick={onHoldAll}>{done === 0 ? 'Hold all units' : 'Hold the other ' + (units.length - done)}</button>}
      {sel && (
        <div className="retreat">
          <label htmlFor="retreat">If {name(sel.region)} is driven out</label>
          <select id="retreat" value={String(standing.retreats?.[sel.region] ?? '')}
            onChange={(e) => {
              const v = e.target.value;
              const retreats = { ...(standing.retreats || {}) };
              if (v === '') delete retreats[sel.region]; else retreats[sel.region] = Number(v);
              onStanding({ ...standing, retreats });
            }}>
            <option value="">Fall back toward home (default)</option>
            <option value="-1">Disband the unit</option>
            {retreatOpts.map((r) => <option key={r} value={r}>Retreat to {name(r)}</option>)}
          </select>
          <p className="hint">Retreats resolve in the same tick, so set them in advance.</p>
        </div>
      )}
      <p className="objective">{objective(setup)}</p>
      <h3 className="op-sub">Muster {world.daysToMuster === 0 ? `is at the end of this ${turnWord(setup).toLowerCase()}` : `in ${world.daysToMuster} ${turnWord(setup).toLowerCase()}${world.daysToMuster === 1 ? '' : 's'}`}</h3>
      <p style={{ fontSize: '0.9rem', margin: '0.2rem 0 0.6rem' }}>
        {balance > 0 ? `You hold ${n.holdings} holdings and have ${n.units} units: you can raise ${balance} at free home holdings.`
          : balance < 0 ? `You hold ${n.holdings} holdings but have ${n.units} units: ${-balance} will be disbanded, farthest from home first.`
          : 'Your holdings and units are in balance.'}
      </p>
      {balance > 0 && (
        <div>
          <h4 className="op-sub">Build queue</h4>
          {freeHomes.map((h) => {
            const b = standing.builds?.find((x) => x.region === h);
            return (
              <div key={h} className="nationrow">
                <span className="grow"><b>{name(h)}</b><small>{map.regions[h].coastal ? 'coastal' : 'inland'} home holding</small></span>
                <select style={{ width: 150 }} value={b ? b.kind ?? basicUnit(era, b.type).id : ''} onChange={(e) => {
                  const builds = (standing.builds || []).filter((x) => x.region !== h);
                  const spec = buildable.find((u) => u.id === e.target.value);
                  if (spec) builds.push({ region: h, type: spec.base, ...(spec.tier === 'basic' ? {} : { kind: spec.id }) });
                  onStanding({ ...standing, builds });
                }}>
                  <option value="">Automatic</option>
                  {buildable.filter((u) => u.base === 'legion' || map.regions[h].coastal).map((u) => (
                    <option key={u.id} value={u.id} disabled={!!u.unlockDay && world.day + world.daysToMuster < u.unlockDay}>
                      {u.name}{u.unlockDay && world.day + world.daysToMuster < u.unlockDay ? ` (from day ${u.unlockDay})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NationsTab({ myId, muted, onMuted, onMessage, onLocate }: { myId: number; muted: number[]; onMuted: () => void; onMessage: (id: number) => void; onLocate: (r: number) => void }) {
  const { api, world, refreshWorld, toast } = useApp();
  const [invites, setInvites] = useState<{ id: number; name: string }[]>([]);
  const [coName, setCoName] = useState('');
  const [subject, setSubject] = useState<Subject>();
  const [sort, setSort] = useState("Holdings");
  const [filter, setFilter] = useState('');
  useEffect(() => { api.call<any>('myInvites').then(setInvites).catch(() => {}); }, [world?.day]);
  if (!world) return null;
  const mine = world.coalitions.find((c) => c.members.includes(myId));
  const run = async (m: string, a: any, ok: string) => { try { await api.call(m, a); await refreshWorld(); setInvites(await api.call('myInvites')); toast(ok); } catch (e: any) { toast(e.message); } };
  const list = world.nations.filter((n) => n.status === 'active' && searchKey([n.name, n.ownerName, cultureById(n.culture)?.name].join(' ')).includes(searchKey(filter))).sort((a, b) => Number(b.id === myId) - Number(a.id === myId) || (sort === "Name" ? a.name.localeCompare(b.name) : sort === "Units" ? b.units - a.units : b.holdings - a.holdings));
  return (
    <div>
      <h3>Coalition</h3>
      {mine ? (
        <div className="card" style={{ padding: '0.7rem' }}>
          <b>{mine.name}</b>
          <div className="muted" style={{ fontSize: '0.85rem' }}>{mine.members.map((id) => world.nations.find((n) => n.id === id)?.name).join(', ')}</div>
          <button className="btn small ghost" style={{ marginTop: '0.5rem' }} onClick={() => run('leaveCoalition', {}, 'You left the coalition. Everyone saw.')}>Leave publicly</button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <input placeholder="Name a new coalition" value={coName} onChange={(e) => setCoName(e.target.value)} />
          <button className="btn small" onClick={() => run('createCoalition', { name: coName }, 'Coalition founded.')}>Found</button>
        </div>
      )}
      {invites.map((i) => (
        <div key={i.id} className="nationrow"><span className="grow">Invitation to <b>{i.name}</b></span><button className="btn small primary" onClick={() => run('joinCoalition', { id: i.id }, `You joined ${i.name}.`)}>Join</button></div>
      ))}
      <hr className="rule" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
        <h3>Nations ({list.length})</h3>
        <input placeholder="Nation or ruler" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 120, padding: '0.3rem 0.5rem' }} aria-label="Search nations" />
      </div>
      <label>Sort by <select value={sort} onChange={e=>setSort(e.target.value)}><option>Holdings</option><option>Units</option><option>Name</option></select></label>
      {!list.length && <p>No matching nations.</p>}
      {list.map((n) => (
        <div key={n.id} className={`nationrow roster ${n.id === myId ? 'me' : ''}`} style={{ ['--nc' as any]: n.color }}>
          <Flag flag={n.flag} width={30} />
          <span className="grow">
            <b><span className="ndot" aria-hidden /><a href={`#/nation/${n.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{n.name}</a>{n.id === myId && <span className="pill you">You</span>}</b>
            <small>{n.holdings} holdings, {n.units} units. {n.bot ? 'Computer-run' : n.ownerName ?? cultureById(n.culture)?.name}</small>
            <span style={{ display: 'flex', gap: 4, marginTop: 2 }}>
              {!n.bot && world.day < n.protectedUntil && <span className="pill prot">protected</span>}
              {!n.bot && n.status === 'active' && <span className={`pill ${n.sealed ? 'sealed' : 'unsealed'}`} title={n.sealed ? 'Orders sealed for today' : 'Still writing orders'}>{n.sealed ? 'sealed' : 'not sealed'}</span>}
              {muted.includes(n.id) && <span className="pill">muted</span>}
              {n.coalition && <span className="pill">{world.coalitions.find((c) => c.id === n.coalition)?.name}</span>}
            </span>
          </span>
          {n.id !== myId && (
            <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <button className="btn small ghost" onClick={() => onMessage(n.id)}>Message</button>
              {mine && !n.coalition && <button className="btn small ghost" onClick={() => run('inviteToCoalition', { nation: n.id }, `Invitation sent to ${n.name}.`)}>Invite</button>}
              {!n.bot && <SafetyButton name={n.name} onClick={() => setSubject({ nation: n })} />}
            </span>
          )}
          <button className="btn small ghost" aria-label={`Locate ${n.name}`} title="Show on map" onClick={() => onLocate(n.capital ?? world.owner.indexOf(n.id))}><Icon name="globe" size={14} /></button>
        </div>
      ))}
      {subject && <SafetyDialog subject={subject} onClose={() => setSubject(undefined)} onMuted={onMuted} />}
    </div>
  );
}

export function HistoryTab({ myId, replay, onReplay }: { myId: number; replay: DayReport | null; onReplay: (r: DayReport | null) => void }) {
  const { api, world, map } = useApp();
  const [reports, setReports] = useState<DayReport[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => { api.call<DayReport[]>('reports', { from: 0 }).then((r) => { setReports(r.slice().reverse()); setOpen(r.length ? r[r.length - 1].day : null); }); }, [world?.day]);
  if (!reports.length) return <div className="quiet"><h3>No reports yet</h3><p>After the turn ends, replay each move and see how your orders resolved.</p></div>;
  return (
    <div>
      {replay && <button className="btn small" style={{ marginBottom: '0.6rem' }} onClick={() => onReplay(null)}>Back to today</button>}
      {reports.map((r) => {
        const mine = r.results.filter((x) => x.nation === myId);
        const lost = r.dislodged.filter((d) => d.unit.nation === myId);
        return (
          <div key={r.day} className="daycard">
            <button className="daySummary" aria-expanded={open === r.day} onClick={() => setOpen(open === r.day ? null : r.day)}>
              <span>{turnWord(world?.setup)} {r.day}{r.muster ? ' · Muster' : ''}</span>
              <span className="muted" style={{ fontWeight: 400, fontSize: '0.8rem' }}>{new Date(r.resolvedAt).toLocaleDateString()}</span>
            </button>
            {open === r.day && (
              <>
                <ul>{r.headlines.map((h, i) => <li key={i}>{h}</li>)}</ul>
                {mine.length > 0 && <>
                  <div className="eyebrow" style={{ padding: '0 0.6rem' }}>Your orders</div>
                  <ul>{mine.map((x, i) => <li key={i} className={x.success ? 'result-ok' : 'result-bad'}>{x.text}{x.success ? '' : <span className="why"> ({x.why ?? x.note ?? 'failed'})</span>}</li>)}</ul>
                </>}
                {lost.length > 0 && <ul>{lost.map((d, i) => <li key={i} className="result-bad">Your {specOf(eraById(setupOf(world ?? {}).era), d.unit).name.toLowerCase()} in {map.regions[d.unit.region].name} was driven out{d.to !== null ? ` to ${map.regions[d.to].name}` : ' and disbanded'}.</li>)}</ul>}
                {!world?.outcome && <div style={{ padding: '0 0.6rem 0.6rem' }}><button className="btn small" onClick={() => onReplay(r)}>Replay on the map</button></div>}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function RegionTab({ region, locate }: { region: number | null; locate: (id:number)=>void }) {
  const { map, world } = useApp();
  const [query,setQuery] = useState('');
  const matches = query.trim() ? map.regions.filter(r=>searchKey(r.name).includes(searchKey(query))).slice(0,8) : [];
  const countries = query.trim() ? world?.nations.filter(n => n.status === 'active' && searchKey(n.name).includes(searchKey(query))).slice(0, 6) ?? [] : [];
  const search = <div className="lookup">
    <input type="search" aria-label="Find region or nation" placeholder="Find a region or nation…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {countries.map(n => <button className="btn small" key={'n'+n.id} onClick={() => { locate(n.capital ?? world!.owner.indexOf(n.id)); setQuery(''); }}>{n.name} · Nation</button>)}
    {matches.map(r=><button className="btn small" key={r.id} onClick={()=>{locate(r.id);setQuery('');}}>{r.name} · {r.continent}</button>)}
    {query.trim() && !matches.length && !countries.length && <p>No region or nation found.</p>}
  </div>;
  if (region === null || !world) return <>{search}<div className="quiet"><h3>Inspect a region</h3><p>Select a region on the map or search by name to see its borders and defences.</p></div></>;
  const r = map.regions[region];
  const owner = world.nations.find((n) => n.id === world.owner[region]);
  const unit = world.units.find((u) => u.region === region);
  const un = unit ? world.nations.find((n) => n.id === unit.nation) : null;
  return (
    <div>
      {search}<h2 className="region-name">{owner?.capital === region && "★ "}{r.name}</h2>
      <p className="region-meta">{r.type === 'sea' ? r.continent : `${r.continent}${r.culture ? `, ${cultureById(r.culture).name} lands` : ''}`}</p>
      <p>{r.lore}</p>
      <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse' }}>
        <tbody>
          <tr><td className="muted">Terrain</td><td>{r.type === 'sea' ? (r.terrain === 'deep' ? 'Open sea' : 'Coastal waters') : cap(r.terrain)}{r.coastal ? ', coastal' : ''}</td></tr>
          <tr><td className="muted">Holding</td><td>{r.holding ? 'Yes, it feeds one unit' : 'No'}</td></tr>
          {r.type === 'land' && <tr><td className="muted">Owner</td><td>{owner ? <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Flag flag={owner.flag} width={20} />{owner.name}</span> : r.holding ? 'Free city' : 'Nobody'}</td></tr>}
          <tr><td className="muted">Unit</td><td>{unit ? (unit.nation === 0 ? 'Free-city garrison (strength 1)' : `${specOf(eraById(setupOf(world).era), unit).name} of ${un?.name}`) : 'None'}</td></tr>
          <tr><td className="muted" style={{ verticalAlign: 'top' }}>Borders</td><td>{r.adj.map(a => <button className="btn small ghost" key={a} onClick={()=>locate(a)}>{map.regions[a].name}</button>)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

function searchKey(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ø/g, 'o').replace(/ł/g, 'l');
}
