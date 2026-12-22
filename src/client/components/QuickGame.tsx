// Quick games in the browser: the setup form, the lobby everyone waits in, and the page for
// people the game went on without.
import { useEffect, useState } from 'react';
import { Check, Dices } from 'lucide-react';
import { go, useApp, type WorldView } from '../state.tsx';
import { TopNav } from './Nav.tsx';
import { Flag } from './Art.tsx';
import { Choice, MapPreview, newSeed } from './WorldSetup.tsx';
import { ERAS } from '../../shared/eras.ts';
import { objective } from '../../shared/campaign.ts';
import { BOT_LABELS, COMPLEXITY, normalizeSetup, SIZES, type WorldSetup } from '../../shared/setup.ts';
import { duration, normalizeQuick, QUICK_GOALS, QUICK_MUSTER, QUICK_SEATS, SHARES, TURN_LIMITS, TURN_MINUTES, type QuickGoal, type QuickRules, type QuickSize } from '../../shared/quick.ts';

const UNITS = { minutes: 1, hours: 60, days: 1440 };
type TimeUnit = keyof typeof UNITS;

export function QuickSetupForm({ busy, onCreate, onCancel }: { busy: boolean; onCreate: (name: string, setup: WorldSetup) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [s, setS] = useState<WorldSetup>(() => normalizeSetup({ quick: { minutes: TURN_MINUTES.usual }, seed: newSeed() }));
  const [amount, setAmount] = useState(String(TURN_MINUTES.usual));
  const [unit, setUnit] = useState<TimeUnit>('minutes');
  const q = s.quick!;
  const size = s.size as QuickSize;
  const set = <K extends keyof WorldSetup>(k: K, v: WorldSetup[K]) => setS((x) => ({ ...x, [k]: v }));
  const rule = (r: Partial<QuickRules>) => setS((x) => ({ ...x, quick: normalizeQuick({ ...x.quick, ...r }, x.size as QuickSize) }));
  const time = (value: string, u: TimeUnit) => {
    setAmount(value); setUnit(u);
    if (Number(value) > 0) rule({ minutes: Number(value) * UNITS[u] });
  };
  return (
    <form className="setup quick" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onCreate(name.trim(), s); }}>
      <div className="setuphead">
        <h2>Start a quick game</h2>
        <button type="button" className="btn small ghost" onClick={onCancel}>Cancel</button>
      </div>

      <section>
        <h3><span className="stepno">1</span>How it ends</h3>
        <Choice name="End condition" value={q.goal} onChange={(goal) => rule({ goal })}
          options={(Object.keys(QUICK_GOALS) as QuickGoal[]).map((g) => [g, QUICK_GOALS[g].label, QUICK_GOALS[g].text])} />
        <div className="options">
          {q.goal === 'share' && <label>Share of cities<select value={q.share} onChange={(e) => rule({ share: Number(e.target.value) })}>
            {SHARES.map((n) => <option key={n} value={n}>{n}%</option>)}
          </select></label>}
          <label>{q.goal === 'cities' ? 'Number of turns' : 'Turn limit'}<select value={q.turns} onChange={(e) => rule({ turns: Number(e.target.value) })}>
            {q.goal !== 'cities' && <option value={0}>No limit</option>}
            {TURN_LIMITS.map((n) => <option key={n} value={n}>{n} turns, up to {duration(n * q.minutes)}</option>)}
          </select></label>
        </div>
        {q.goal !== 'cities' && q.turns > 0 && <p className="hint">If nobody has won after {q.turns} turns, the nation with the most cities wins.</p>}
      </section>

      <section>
        <h3><span className="stepno">2</span>Time between turns</h3>
        <div className="turnTime">
          <input type="number" aria-label="Time between turns" required value={amount} onChange={(e) => time(e.target.value, unit)}
            min={unit === 'minutes' ? TURN_MINUTES.min : 0.1} max={TURN_MINUTES.max / UNITS[unit]} step={unit === 'minutes' ? 1 : 'any'} />
          <select aria-label="Unit of time" value={unit} onChange={(e) => time(amount, e.target.value as TimeUnit)}>
            {Object.keys(UNITS).map((u) => <option key={u}>{u}</option>)}
          </select>
        </div>
        <p className="hint">Anything from 1 minute to 7 days. A turn ends sooner when every player has sealed their orders.</p>
      </section>

      <section className="mapstep">
        <div>
          <h3><span className="stepno">3</span>Map and players</h3>
          <Choice name="Map size" value={size} onChange={(v) => setS((x) => ({ ...x, size: v, quick: normalizeQuick(x.quick, v) }))}
            options={[['skirmish', 'Small', `Up to ${QUICK_SEATS.skirmish} players`], ['regional', 'Medium', `Up to ${QUICK_SEATS.regional} players`]]} />
          <div className="options">
            <label>Players needed to start<select value={q.players} onChange={(e) => rule({ players: Number(e.target.value) })}>
              {Array.from({ length: QUICK_SEATS[size] - 1 }, (_, i) => i + 2).map((n) => <option key={n}>{n}</option>)}
            </select></label>
            <label>Era<select value={s.era} onChange={(e) => set('era', e.target.value as WorldSetup['era'])}>
              {ERAS.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select></label>
            <label>Rules<select value={s.complexity} onChange={(e) => set('complexity', e.target.value as WorldSetup['complexity'])}>
              {Object.entries(COMPLEXITY).map(([id, c]) => <option key={id} value={id}>{c.label}</option>)}
            </select></label>
            <label>Computer nations<select value={s.bots} onChange={(e) => set('bots', e.target.value as WorldSetup['bots'])}>
              {Object.entries(BOT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
          </div>
          <button type="button" className="btn small" onClick={() => set('seed', newSeed())}><Dices size={16} aria-hidden /> Another map</button>
        </div>
        <MapPreview setup={s} />
      </section>

      <div className="setupfoot">
        <label>Game name<input required maxLength={48} value={name} onChange={(e) => setName(e.target.value)} placeholder="Friday night war" /></label>
        <button className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Opening…' : 'Open the lobby'}</button>
      </div>
      <p className="hint">You get an invitation to share. The game starts when you start it, once enough players have joined.</p>
    </form>
  );
}

/** Leaves the world this tab is in and returns to the list. */
function backToWorlds() {
  sessionStorage.removeItem('dominion.room');
  location.hash = '/worlds';
  location.reload();
}

export function Lobby({ world }: { world: WorldView }) {
  const { api, me, refreshWorld, refreshMe, toast } = useApp();
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const lobby = world.lobby!, setup = world.setup, q = setup.quick!;
  const hosting = me?.id === lobby.hostId;
  const host = lobby.players.find((p) => p.id === lobby.hostId)?.username;
  const ready = lobby.players.filter((p) => p.nationId).length;
  const missing = Math.max(0, q.players - ready);
  useEffect(() => {
    if (!hosting) return;
    const id = sessionStorage.getItem('dominion.room');
    api.call<{ id: string; invite?: string }[]>('listWorlds').then((list) => setInvite(list.find((r) => r.id === id)?.invite ?? '')).catch(() => {});
  }, [api, hosting]);
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Select the code and copy it manually.'); }
  };
  const link = () => { const u = new URL(location.pathname, location.origin); u.hash = '/worlds?invite=' + encodeURIComponent(invite); return u.href; };
  async function start() {
    setBusy(true);
    try { await api.call('startGame'); await Promise.all([refreshMe(), refreshWorld()]); }
    catch (e: any) { toast(e.message); setBusy(false); await refreshWorld(); }
  }
  async function leave() {
    setBusy(true);
    try { await api.call('leaveLobby'); backToWorlds(); } catch (e: any) { toast(e.message); setBusy(false); }
  }
  return <><TopNav /><main className="directory quickLobby">
    <h1>{world.name}</h1>
    <p role="status">{missing ? `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'} to choose a nation.`
      : hosting ? 'Everyone needed is here. Start when you are ready.' : `Everyone needed is here. Waiting for ${host} to start.`}</p>
    <div className="roomLayout">
      <section>
        <h2>Players</h2>
        <ul className="seats">
          {lobby.players.map((p) => {
            const n = world.nations.find((x) => x.id === p.nationId);
            return <li key={p.id}>
              {n ? <Flag flag={n.flag} width={48} /> : <span className="noflag" />}
              <span><b>{n?.name ?? p.username}</b><small>{n ? p.username : 'Choosing a nation'}{p.id === lobby.hostId ? ', host' : ''}{p.id === me?.id ? ', you' : ''}</small></span>
              {n && <Check size={20} aria-label="Ready" />}
            </li>;
          })}
          {Array.from({ length: missing - (lobby.players.length - ready) }, (_, i) => <li key={i} className="open"><span className="noflag" /><span>Open seat</span></li>)}
        </ul>
        <div className="lobbyActions">
          {hosting ? <button className="btn primary big" disabled={busy || missing > 0} onClick={start}>Start the game</button>
            : <button className="btn" disabled={busy} onClick={leave}>Leave this game</button>}
        </div>
      </section>
      <aside>
        {invite && <div className="createCard">
          <h3>Invite players</h3>
          <p>Up to {lobby.seats} can play. Anyone with this code can join until you start.</p>
          <input aria-label="Invitation code" readOnly onFocus={(e) => e.target.select()} value={invite} />
          <button className="btn primary" onClick={() => copy(link(), 'Invitation link copied')}>Copy invitation link</button>{' '}
          <button className="btn" onClick={() => copy(invite, 'Code copied')}>Copy code</button>
        </div>}
        <dl className="gameFacts">
          <dt>Ends</dt><dd>{objective(setup)}</dd>
          <dt>Time between turns</dt><dd>{duration(q.minutes)}, or sooner when everyone seals</dd>
          <dt>Muster</dt><dd>Every {QUICK_MUSTER} turns</dd>
          <dt>Era</dt><dd>{ERAS.find((e) => e.id === setup.era)?.name}, {COMPLEXITY[setup.complexity].label}</dd>
          <dt>Map</dt><dd>{SIZES[setup.size].regions} regions</dd>
          <dt>Computer nations</dt><dd>{BOT_LABELS[setup.bots]}</dd>
        </dl>
      </aside>
    </div>
  </main></>;
}

/** A quick game in progress, seen by someone with no nation in it: knocked out, or never founded. */
export function Sidelined({ world, fallen }: { world: WorldView; fallen?: string }) {
  const { refreshWorld } = useApp();
  useEffect(() => { refreshWorld(); }, [refreshWorld]);
  const standings = world.nations.filter((n) => n.status === 'active').sort((a, b) => b.holdings - a.holdings);
  return <><TopNav /><main className="page">
    <h1>{fallen ? `${fallen} is out of the game` : 'This game started without you'}</h1>
    <p>{fallen ? 'Quick games have no second start, but you can watch how it ends.' : 'You had not chosen a nation when the host started it.'} It is turn {world.day}. {objective(world.setup)}.</p>
    <ol className="standings">{standings.map((n) => <li key={n.id}><a href={`#/nation/${n.id}`}>{n.name}</a> {n.holdings} {n.holdings === 1 ? 'city' : 'cities'}, {n.units} units</li>)}</ol>
    <a className="btn primary" href="#/chronicle">Read the Chronicle</a> <button className="btn" onClick={() => go('/worlds')}>Worlds</button>
  </main></>;
}
