import { basicUnit, eraById } from '../../shared/eras.ts';
// Admin testing tools. Shown only to world admins; every action is checked again on the server.
import { useEffect, useState } from 'react';
import { useApp } from '../state.tsx';
import { Icon } from './Art.tsx';

type Overview = {
  day: number; muster: boolean; daysToMuster: number;
  settings: { openTick: boolean; autoResolve?: boolean; tickHourUtc: number; tickEveryMinutes: number };
  players: { id: string; username: string; isAdmin: boolean; nation: string | null }[];
  nations: { id: number; name: string; bot: boolean; protectedUntil: number }[];
};

export function AdminPanel({ region, onClose, onChanged }: { region: number | null; onClose: () => void; onChanged: () => Promise<void> | void }) {
  const { api, map, world, me, toast } = useApp();
  const era = eraById(world?.setup?.era);
  const [ov, setOv] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState(1);
  const [unitNation, setUnitNation] = useState<number>(me?.nationId ?? 0);
  const [unitType, setUnitType] = useState(() => basicUnit(era, 'legion').id);
  const [protNation, setProtNation] = useState<number>(me?.nationId ?? 0);
  const load = async () => { try { setOv(await api.call('adminOverview')); } catch (e: any) { toast(e.message); } };
  useEffect(() => { load(); }, [world?.day]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (method: string, args: any, done: (r: any) => string) => {
    setBusy(true);
    try { const r = await api.call(method, args); toast(done(r)); await onChanged(); await load(); }
    catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const r = region !== null ? map.regions[region] : null;
  const unitHere = r ? world?.units.find((u) => u.region === r.id) : undefined;
  const nationName = (id: number) => (id === 0 ? 'Free city' : world?.nations.find((n) => n.id === id)?.name ?? '?');
  const active = (ov?.nations ?? []);

  return (
    <div className="admin-panel card" role="dialog" aria-label="Admin tools">
      <div className="admin-head">
        <div style={{flex:1}}><div className="eyebrow">Administrator</div><h3>World controls</h3></div>
        <button className="btn small ghost" onClick={onClose} aria-label="Close admin tools"><Icon name="x" size={14} /></button>
      </div>
      {!ov ? <p className="muted">Loading…</p> : (
        <>
          <section>
            <h4>Time</h4>
            <p className="muted">Day {ov.day}. {ov.muster ? 'Today is Muster Day.' : `Muster in ${ov.daysToMuster} day${ov.daysToMuster === 1 ? '' : 's'}.`} Every skipped day runs the full daily tick: computer nations move, battles resolve, the chronicle is written.</p>
            <div className="admin-row">
              <input type="number" min={1} max={30} value={days} onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} aria-label="Days to skip" style={{ width: 70 }} />
              <button className="btn small primary" disabled={busy} onClick={() => run('adminAdvance', { days }, (x) => `Skipped ${x.resolved} day${x.resolved === 1 ? '' : 's'}. Now day ${x.day}.`)}>Fast-forward {days} day{days === 1 ? '' : 's'}</button>
            </div>
            <div className="admin-row">
              <button className="btn small" disabled={busy || ov.muster} onClick={() => run('adminToMuster', {}, (x) => `Day ${x.day} is Muster Day.`)}>Jump to Muster Day</button>
              <button className="btn small" disabled={busy} onClick={() => run('adminToMuster', { resolve: true }, (x) => `Muster resolved. Now day ${x.day}.`)}>Jump past next muster</button>
            </div>
            <label className="admin-check">
              <input type="checkbox" checked={ov.settings.openTick} disabled={busy} onChange={(e) => run('adminSetOpenTick', { open: e.target.checked }, (x) => (x.settings.openTick ? 'Every player can now resolve the day early.' : 'Only admins can resolve the day early.'))} />
              Let every player use “Resolve now”
            </label>
            <label className="admin-check">
              <input type="checkbox" checked={ov.settings.autoResolve !== false} disabled={busy} onChange={(e) => run('adminSetAutoResolve', { on: e.target.checked }, (x) => (x.settings.autoResolve ? 'The day now resolves as soon as every player has sealed.' : 'Sealing no longer resolves the day early.'))} />
              Resolve as soon as every player has sealed
            </label>
          </section>

          <section>
            <h4>Selected region</h4>
            {!r ? <p className="muted">Click a region on the map to place or remove units and change its owner.</p> : (
              <>
                <p className="muted"><b>{r.name}</b> · {r.type}{r.coastal ? ', coast' : ''}{r.holding ? ', holding' : ''}. Owner: {nationName(world!.owner[r.id])}. {unitHere ? `Unit: ${nationName(unitHere.nation)} ${unitHere.type}.` : 'No unit.'}</p>
                {unitHere ? (
                  <button className="btn small danger" disabled={busy} onClick={() => run('adminRemoveUnit', { region: r.id }, () => 'Unit removed.')}>Remove unit</button>
                ) : r.type !== 'ice' && (
                  <div className="admin-row">
                    <select value={unitNation} onChange={(e) => setUnitNation(Number(e.target.value))} aria-label="Unit belongs to">
                      <option value={0}>Free city</option>
                      {active.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                    <select value={unitType} onChange={(e) => setUnitType(e.target.value)} aria-label="Unit type">
                      {era.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                    <button className="btn small" disabled={busy} onClick={() => run('adminPlaceUnit', { region: r.id, type: era.units.find((u) => u.id === unitType)!.base, kind: unitType, nation: unitNation }, () => 'Unit placed.')}>Place</button>
                  </div>
                )}
                {r.type === 'land' && (
                  <div className="admin-row">
                    <select defaultValue={world!.owner[r.id]} key={`${r.id}-${world!.owner[r.id]}`} id="admin-owner" aria-label="New owner">
                      <option value={0}>Free (no owner)</option>
                      {active.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                    <button className="btn small" disabled={busy} onClick={() => run('adminSetOwner', { region: r.id, nation: Number((document.getElementById('admin-owner') as HTMLSelectElement).value) }, () => 'Owner changed.')}>Set owner</button>
                  </div>
                )}
              </>
            )}
          </section>

          <section>
            <h4>Newcomer protection</h4>
            <div className="admin-row">
              <select value={protNation} onChange={(e) => setProtNation(Number(e.target.value))} aria-label="Nation">
                {active.filter((n) => !n.bot).map((n) => <option key={n.id} value={n.id}>{n.name}{n.protectedUntil > ov.day ? ` (until day ${n.protectedUntil})` : ''}</option>)}
              </select>
              <button className="btn small" disabled={busy || !protNation} onClick={() => run('adminSetProtection', { nation: protNation, days: 0 }, () => 'Protection ended.')}>End now</button>
              <button className="btn small" disabled={busy || !protNation} onClick={() => run('adminSetProtection', { nation: protNation, days: 3 }, (x) => `Protected until day ${x.protectedUntil}.`)}>+3 days</button>
            </div>
          </section>

          <section>
            <h4>Players</h4>
            <ul className="admin-players">
              {ov.players.map((p) => (
                <li key={p.id}>
                  <span><b>{p.username}</b>{p.nation ? ` · ${p.nation}` : ''}{p.isAdmin ? ' · admin' : ''}</span>
                  {p.id !== me?.id && (
                    <button className="btn small ghost" disabled={busy} onClick={() => run('adminSetAdmin', { user: p.id, admin: !p.isAdmin }, () => (p.isAdmin ? `${p.username} is no longer an admin.` : `${p.username} is now an admin.`))}>{p.isAdmin ? 'Remove admin' : 'Make admin'}</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
