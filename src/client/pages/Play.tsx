import { Check, ChevronDown, Globe2, Layers, LockKeyhole, Tags, Undo2 } from 'lucide-react';
import { Briefing, MapNotes, Preferences, sound } from '../components/Campaign';
import type { Overlay } from '../globe/GlobeView';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useNow, fmtTurnClock, go, prefs, type MyState } from '../state.tsx';
import { GlobeHost } from '../components/GlobeHost.tsx';
import { Flag, Icon } from '../components/Art.tsx';
import { FlagDialog } from '../components/FlagMaker.tsx';
import { UnitToken } from '../components/Piece.tsx';
import { Chat } from '../components/Chat.tsx';
import { AdminPanel } from '../components/AdminPanel.tsx';
import { ManualDrawer } from '../components/Manual.tsx';
import { OrdersTab, NationsTab, HistoryTab, RegionTab } from '../components/Panels.tsx';
import type { GlobeView, Arrow } from '../globe/GlobeView.ts';
import type { Order, Unit } from '../../shared/engine.ts';
import type { DayReport } from '../../shared/game.ts';
import { carriable, describeOrder, landings, moveTargets, supportable, supportInto } from '../../shared/rules.ts';
import { rulesFor, setupOf } from '../../shared/setup.ts';
import { Sidelined } from '../components/QuickGame.tsx';
import { turnWord } from '../../shared/quick.ts';
import { basicUnit, eraById, roster, specOf } from '../../shared/eras.ts';

type Mode = 'move' | 'support' | 'convoy' | null;
const INK = '#16202b';
/** One colour per order, the same on the map's arrows, the order buttons and the order list. */
const ORDER_COLOR: Record<Order['kind'], string> = { move: '#b8452f', support: '#3b7d5b', convoy: '#24549c', hold: '#f3d98f' };
/** Where units really went that day: successful moves and retreats. */
const movesOf = (r: DayReport) => [
  ...r.results.flatMap((x) => (x.order.kind === 'move' && x.success ? [{ from: x.order.unit, to: x.order.to }] : [])),
  ...r.dislodged.flatMap((d) => (d.to === null ? [] : [{ from: d.unit.region, to: d.to }])),
];

export function Play() {
  const { api, map, me, world, refreshWorld, refreshMe, toast } = useApp();
  const now = useNow();
  const g = useRef<GlobeView | null>(null);
  const [my, setMy] = useState<MyState | null>(null);
  const [orders, setOrders] = useState<Map<number, Order>>(new Map());
  const [undo, setUndo] = useState<Map<number, Order>[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [helper, setHelper] = useState<number | null>(null); // unit being supported / convoyed
  const [region, setRegion] = useState<number | null>(null);
  const [left, setLeft] = useState<string>(() => prefs.get('ob-left') || 'orders');
  const [leftOpen, setLeftOpen] = useState(() => prefs.get('ob-left-open') !== '0');
  const [rightOpen, setRightOpen] = useState(() => prefs.get('ob-right-open') === '1');
  const [labels, setLabels] = useState(() => prefs.get('ob-labels') !== '0');
  const [flat, setFlat] = useState(false);
  const [mPanel, setMPanel] = useState<'left' | 'right'>('left');
  const [hover, setHover] = useState<{ r: number; x: number; y: number } | null>(null);
  const hoverR = hover?.r ?? null;
  const [menu, setMenu] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [openDm, setOpenDm] = useState<number | null>(null);
  const [replay, setReplay] = useState<DayReport | null>(null);
  const [hideProt, setHideProt] = useState(() => !!prefs.get('ob-prot-seen'));
  const [layers, setLayers] = useState(false);
  const [layer, setLayer] = useState<Overlay['layer']>('atlas');
  const [showMissing, setShowMissing] = useState(false);
  const [changes, setChanges] = useState(false);
  const [briefing, setBriefing] = useState(0);
  const [help, setHelp] = useState(false);
  const [manual, setManual] = useState(false);
  const [chapter, setChapterState] = useState(() => prefs.get('ob-manual-ch') || 'start');
  const setChapter = (c: string) => { setChapterState(c); prefs.set('ob-manual-ch', c); };
  const [tour, setTour] = useState<number | null>(() => (prefs.get('ob-tour') ? null : 0));
  const endTour = () => { setTour(null); prefs.set('ob-tour', '1'); };
  useEffect(() => { if (selected !== null) setTour(null); }, [selected]);
  const saveTimer = useRef<any>(null);
  const loaded = useRef(false);

  useEffect(() => { prefs.set('ob-left', left); prefs.set('ob-left-open', leftOpen ? '1' : '0'); prefs.set('ob-right-open', rightOpen ? '1' : '0'); }, [left, leftOpen, rightOpen]);

  const loadMine = useCallback(async () => {
    const s = await api.call<MyState | null>('myState');
    setMy(s);
    if (s?.orders) setOrders(new Map(s.orders.map((o: Order) => [o.unit, o])));
    loaded.current = true;
  }, [api]);
  useEffect(() => {
    if (me === null) { go('/login'); return; }
    if (me && !me.nationId) { go('/found'); return; }
    if (me) loadMine();
  }, [me, loadMine]);
  // reload after each tick
  useEffect(() => { if (world && loaded.current) { setReplay(null); clearTimeout(saveTimer.current); setUndo([]); loadMine(); setSelected(null); setMode(null); } }, [world?.day]);

  const myId = my?.nation?.id ?? -1;
  const units = world?.units ?? [];
  const unitAt = useMemo(() => new Map(units.map((u) => [u.region, u])), [units]);
  const myUnits = useMemo(() => units.filter((u) => u.nation === myId), [units, myId]);
  const nation = (id: number) => world?.nations.find((n) => n.id === id);
  const sel = selected !== null ? unitAt.get(selected) ?? null : null;
  const setup = setupOf(world ?? {});
  const era = eraById(setup.era);
  /** The era's unit abilities for the board as it stands. */
  const rules = useMemo(() => (world ? rulesFor(setup, map, world) : undefined), [world, map]);
  const uname = (u?: Unit) => (u ? specOf(era, u).name.toLowerCase() : undefined);

  // ---------- order editing ----------
  const commit = (next: Map<number, Order>) => {
    setUndo((u) => [...u.slice(-30), orders]);
    setOrders(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const r: any = await api.call('setOrders', { day:world?.day, orders: [...next.values()] });
        if (r.errors?.length) toast(r.errors[0].error);
      } catch (e: any) { toast(e.message); }
    }, 350);
  };
  const [lastSet, setLastSet] = useState<{ text: string; at: number } | null>(null);
  /** Record an order, then move straight on to the next unit that still needs one. */
  const setOrder = (o: Order, advance = true, also: Order[] = []) => {
    const next = new Map(orders); next.set(o.unit, o); for (const a of also) next.set(a.unit, a); commit(next);
    const u = unitAt.get(o.unit);
    if (u) setLastSet({ text: describeOrder(map, o, uname(u)) + (also.length ? `, and ${also.map((a) => describeOrder(map, a, uname(unitAt.get(a.unit)))).join(', ')}` : ''), at: Date.now() });
    if (!advance) return;
    const todo = myUnits.find((x) => !next.has(x.region) && x.region !== o.unit);
    if (todo) { setSelected(todo.region); setMode('move'); setHelper(null); g.current?.flyTo(todo.region); }
    else finish();
  };
  const doUndo = () => { const prev = undo[undo.length - 1]; if (!prev) return; setUndo(undo.slice(0, -1)); setOrders(prev); clearTimeout(saveTimer.current); api.call('setOrders', { day:world?.day, orders: [...prev.values()] }).catch(e => toast(e.message)); };
  const lastSel = useRef<number | null>(null);
  const finish = () => { if (selected !== null) lastSel.current = selected; setSelected(null); setMode(null); setHelper(null); };

  // ---------- highlights ----------
  const targets = useMemo(() => {
    if (!sel || !mode) return [] as number[];
    if (mode === 'move') return moveTargets(map, sel, units, rules);
    const hu = helper === null ? null : unitAt.get(helper);
    if (mode === 'support') return hu ? supportInto(map, sel, hu, units, rules) : supportable(map, sel, units, rules);
    return hu ? landings(map, sel, hu, units, rules) : carriable(map, sel, units, rules);
  }, [sel, mode, helper, units, unitAt, map, rules]);

  useEffect(() => {
    if (!g.current) return;
    g.current.setHighlights(targets, replay ? null : selected);
  }, [targets, selected, replay]);

  useEffect(() => {
    if (!g.current || !world || !my?.nation) return;
    g.current.setOverlay({
      layer: replay ? 'atlas' : layer, pins: replay ? {} : my.pins ?? {},
      unordered: !replay && showMissing ? myUnits.filter(u => !orders.has(u.region)).map(u => u.region) : [],
      changes: !replay && changes ? world.changes ?? [] : [],
    });
  }, [my, world, orders, myUnits, showMissing, changes, layer, replay]);
  // ---------- globe sync ----------
  useEffect(() => {
    if (!g.current || !world) return;
    if (replay) {
      setLayers(false);
      g.current.setWorld(world.owner, world.nations, replay.after);
      g.current.animateFrom(replay.before, movesOf(replay));
      return;
    }
    g.current.setWorld(world.owner, world.nations, world.units);
  }, [world, replay]);
  useEffect(() => {
    if (!g.current) return;
    let arrows: Arrow[];
    if (replay) {
      arrows = replay.results.filter((r) => r.order.kind !== 'hold' && r.nation > 0).map((r) => toArrow(r.order, nation(r.nation)?.color ?? INK, !r.success));
    } else {
      arrows = [...orders.values()].map((o) => toArrow(o, ORDER_COLOR[o.kind], false));
      // the order being edited is drawn as a preview, following the cursor over legal targets
      const hr = hoverR !== null && targets.includes(hoverR) ? hoverR : null;
      const accent = ORDER_COLOR[mode ?? 'move'];
      const pv: Arrow[] = [];
      if (sel && mode === 'move' && hr !== null) pv.push({ kind: 'move', from: sel.region, to: hr, color: accent });
      if (sel && mode === 'support' && helper === null && hr !== null) pv.push({ kind: 'support', from: sel.region, to: hr, color: accent, faint: true });
      if (sel && mode === 'support' && helper !== null) {
        if (hr !== null && hr !== helper) pv.push({ kind: 'move', from: helper, to: hr, color: ORDER_COLOR.move, faint: true }, { kind: 'support', from: sel.region, to: hr, via: helper, color: accent });
        else pv.push({ kind: 'support', from: sel.region, to: helper, color: accent, faint: hr === null });
      }
      if (sel && mode === 'convoy' && helper !== null && hr !== null) pv.push({ kind: 'convoy', from: helper, to: hr, color: accent });
      if (pv.length && sel) arrows = [...arrows.filter((a) => a.from !== sel.region), ...pv];
    }
    g.current.setArrows(arrows);
  }, [orders, replay, sel, mode, helper, hoverR, targets]);

  const onRegionClick = (r: number) => {
    setRegion(r);
    if (replay) return;
    const u = unitAt.get(r);
    if (sel && mode) {
      if (mode === 'move') {
        if (targets.includes(r)) { setOrder({ kind: 'move', unit: sel.region, to: r }); return; }
      } else if (mode === 'support') {
        if (helper === null) { if (targets.includes(r)) { setHelper(r); return; } }
        else if (targets.includes(r)) {
          setOrder(r === helper ? { kind: 'support', unit: sel.region, target: helper } : { kind: 'support', unit: sel.region, target: helper, to: r });
          return;
        }
      } else if (mode === 'convoy') {
        if (helper === null) { if (targets.includes(r)) { setHelper(r); return; } }
        else if (targets.includes(r)) {
          // the carried legion needs the matching move; set it too when the legion is ours
          const lu = unitAt.get(helper);
          const also: Order[] = lu && lu.nation === myId && moveTargets(map, lu, units, rules).includes(r) ? [{ kind: 'move', unit: helper, to: r }] : [];
          setOrder({ kind: 'convoy', unit: sel.region, target: helper, to: r }, true, also);
          return;
        }
      }
      // in the middle of a two-click order, a wrong click explains itself instead of dropping the order
      if ((mode === 'support' || mode === 'convoy') && r !== sel.region) {
        if (mode === 'convoy' && helper === null) toast(u?.type === 'legion' ? 'This ship cannot carry that unit. Choose a highlighted coastal unit.' : 'Choose a highlighted coastal unit.');
        else if (mode === 'convoy') toast('Click a yellow coast to land on. Press Esc to cancel.');
        else if (helper === null) toast(u ? 'Your unit cannot reach anywhere that unit could go.' : 'Click a unit to support: yours or another nation’s.');
        else toast('Click a yellow region. Press Esc to cancel.');
        return;
      }
    }
    if (u && u.nation === myId) { setSelected(r); setMode('move'); setHelper(null); return; }
    finish();
    if (!leftOpen || left !== 'region') { setLeft('region'); setMPanel('left'); setLeftOpen(true); }
  };
  const onDrag = (from: number, to: number) => {
    if (replay) return;
    const u = unitAt.get(from);
    if (!u || u.nation !== myId) return;
    if (moveTargets(map, u, units, rules).includes(to)) { setOrder({ kind: 'move', unit: from, to }, false); }
    else toast('That unit cannot reach there.');
  };
  // handlers read latest state through a ref
  const canDrag = (r: number) => !replay && unitAt.get(r)?.nation === myId;
  const handlers = useRef({ onRegionClick, onDrag, canDrag });
  handlers.current = { onRegionClick, onDrag, canDrag };

  // ---------- keyboard ----------
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' && layers) { setLayers(false); return; }
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const key = e.key.toLowerCase();
      if (key === '?' || (key === '/' && e.shiftKey)) { e.preventDefault(); setManual((m) => !m); return; }
      if (key === 'escape' && manual) { setManual(false); return; }
      if (manual || adminOpen) return;
      if (key === 'escape' && menu) { setMenu(false); return; }
      if (key === 'escape' && help) { setHelp(false); return; }
      if (key === 'escape' && tour !== null) { endTour(); return; }
      if (e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
      if (t.closest('button,a,summary') && [' ', 'enter', 'tab'].includes(key)) return;
      if (replay && key !== 'f') return;
      if (key === 'n' || (key === 'tab' && selected !== null)) {
        e.preventDefault();
        if (!myUnits.length) return;
        const i = myUnits.findIndex((u) => u.region === (selected ?? lastSel.current));
        const step = e.shiftKey ? -1 : 1;
        const start = i < 0 && e.shiftKey ? 0 : i;
        let nx = myUnits[(start + step + myUnits.length) % myUnits.length];
        // prefer the next unit that still has no order
        for (let k = 1; k <= myUnits.length; k++) { const c = myUnits[(start + step * k + myUnits.length) % myUnits.length]; if (!orders.has(c.region)) { nx = c; break; } }
        setSelected(nx.region); setMode('move'); setHelper(null); g.current?.flyTo(nx.region);
      } else if (key === 'escape' || key === 'enter') finish();
      else if (key === 'z' && !e.metaKey) doUndo();
      else if (key === 'f') toggleFlat();
      else if (key === ' ') { e.preventDefault(); toggleReady(); }
      else if (sel) {
        if (key === 'h') setOrder({ kind: 'hold', unit: sel.region });
        if (key === 'm') { setMode('move'); setHelper(null); }
        if (key === 's') { setMode('support'); setHelper(null); }
        if (key === 'c' && rules?.convoys !== false && sel.type === 'fleet' && map.regions[sel.region].type === 'sea') { setMode('convoy'); setHelper(null); }
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const toggleFlat = () => { const f = !flat; setFlat(f); g.current?.setFlat(f); };
  const timing = (world?.settings.manual ? 'The turn ends when the host resolves it' : 'The turn ends at the deadline')
    + (world?.settings.autoResolve === false ? '.' : ' or when all active players seal.');
  const toggleReady = async () => {
    if (!my?.nation) return;
    if (!my.ready && missing && !window.confirm(
      (missing === 1 ? 'One unit has no order and will hold.' : missing + ' units have no orders and will hold.')
      + ' ' + timing + '\n\nSeal these orders?'
    )) return;
    if (!my.ready) { clearTimeout(saveTimer.current); sound("seal"); }
    try { const r: any = await api.call('setReady', { day:world?.day, ready: !my.ready, orders: [...orders.values()] }); if (r.resolved) { toast(`Everyone sealed their orders. ${turnWord(setup)} ${r.resolved} has been resolved.`); await refreshWorld(); return; } setMy({ ...my, ready: r.ready }); refreshWorld(); if (r.ready) toast('Sealed. ' + timing); } catch (e: any) { toast(e.message); }
  };
  const resolveNow = async () => {
    setMenu(false);
    try { await api.call('resolveNow'); await refreshWorld(); toast('The day has been resolved.'); } catch (e: any) { toast(e.message); }
  };

  if (!world || !my) return <div className="loader">Unrolling the map…</div>;
  if (!my.nation && setup.quick) return <Sidelined world={world} fallen={my.pastNation?.name} />;
  if (!my.nation) {
    return (
      <div className="authwrap"><div className="card deckle authcard">
        <h2>{my.pastNation ? `${my.pastNation.name} is no more` : 'No nation yet'}</h2>
        <p>{my.pastNation ? 'Your nation has fallen or gone dormant. Every ending is a beginning: found a new one.' : 'Found a nation to start playing.'}</p>
        <button className="btn primary" onClick={() => go('/found')}>Found a nation</button>
      </div></div>
    );
  }
  const n = world.nations.find(x => x.id === my.nation?.id) ?? my.nation;
  const locate = (r: number) => { setRegion(r); g.current?.flyTo(r, 2.4); };
  const reusable = (my.repeat ?? []).filter(o => !orders.has(o.unit));
  const left_ms = world.nextTickAt - now;
  const missing = myUnits.filter((u) => !orders.has(u.region)).length;
  const hoverRegion = hover ? map.regions[hover.r] : null;
  const hoverUnit = hover ? unitAt.get(hover.r) : undefined;
  const ownerOf = (r: number) => nation(world.owner[r]);

  let barText = 'Click one of your units to give it an order, or drag it onto a neighbouring region.';
  if (replay) barText = `Replaying ${turnWord(setup).toLowerCase()} ${replay.day}. Coloured arrows show every order; red ones failed.`;
  else if (sel && mode === 'move') barText = targets.length ? 'Choose a destination or a highlighted region.' : 'No legal moves. Choose another order.';
  else if (sel && mode === 'support') barText = helper === null ? 'Click the unit you want to help.' : `Click where ${map.regions[helper].name} is going, or click it again to help it hold.`;
  else if (sel && mode === 'convoy') barText = helper === null ? (targets.length ? 'Choose a highlighted unit to carry.' : 'No eligible passenger has a route through these waters.') : `Click the coast where ${map.regions[helper].name}’s unit lands.`;
  else if (sel) barText = 'Current order: ' + describeOrder(map, orders.get(sel.region) ?? { kind: 'hold', unit: sel.region }, uname(sel));

  return (
    <div className={`game ${leftOpen ? '' : 'left-closed'} ${rightOpen ? '' : 'right-closed'} m-${mPanel}`}>
      <Briefing id={n.id} founded={n.foundedDay} unread={my.unread ?? 0} request={briefing}
        replay={r => { finish(); setReplay(r); setLeft('history'); setMPanel('left'); setLeftOpen(true); }} />
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Dominion home">Dominion</a>
        {!api.demo && <a className="switchWorld" href="#/worlds" aria-label={`Worlds / ${world.name}`} title="Switch worlds">
          <Globe2 size={17}/><span className="hide-sm">{world.name}</span><span className="show-sm">Worlds</span><ChevronDown size={14}/>
        </a>}
        <div className="sep hide-sm" />
        <a className="who" href={`#/nation/${n.id}`} aria-label={`View ${n.name}`} title={my.protected ? `Protected from other players until day ${n.protectedUntil}` : undefined}>
          <Flag flag={n.flag} width={36} />
          <span className="hide-sm"><b>{n.name}</b><small>{n.holdings} holdings, {n.units} units{my.protected ? ', protected' : ''}</small></span>
        </a>
        <div className="grow" />
        <div className={`daychip ${left_ms < (setup.quick ? 60000 : 3600000) ? 'urgent' : ''}`} title={world.daysToMuster === 0 ? 'Muster: units are built or disbanded when this turn ends' : `Muster in ${world.daysToMuster} ${turnWord(setup).toLowerCase()}${world.daysToMuster === 1 ? '' : 's'}`}>
          <span>{turnWord(setup)} {world.day}{setup.quick?.turns ? ` of ${setup.quick.turns}` : ''}</span><span className="t">{world.settings.manual ? 'Host-run' : fmtTurnClock(left_ms, !!setup.quick)}</span>
          {world.stats.players > 0 && <span className="sealedcount" title={timing}>{world.stats.sealed}/{world.stats.players} sealed</span>}
        </div>
        <button className={`btn small ghost manualbtn ${manual ? 'on' : ''} ${tour === 4 ? 'beacon' : ''}`} onClick={() => setManual(!manual)} title="Game Manual (?)" aria-label="Game Manual" aria-expanded={manual}>
          <Icon name="book" size={16} /><span className="hide-sm">Game manual</span>
        </button>
        <button className={`ready ${my.ready ? 'on' : ''} ${tour === 3 ? 'beacon' : ''}`} data-incomplete={!!missing && !my.ready} onClick={toggleReady} title={my.ready ? "Unseal orders (Space)" : "Seal orders (Space). Unassigned units hold."}>
          <span className="seal">{my.ready ? <Check size={16}/> : <LockKeyhole size={16}/>}</span>{my.ready ? 'Orders sealed' : missing ? `Seal, ${missing} hold` : 'Seal my orders'}
        </button>
        <button className="btn small ghost settings" onClick={() => setMenu(!menu)} aria-label={my.openReports ? `Settings, ${my.openReports} reports waiting` : 'Settings'} aria-expanded={menu}><Icon name="gear" />{my.openReports > 0 && <span className="badge">{my.openReports}</span>}</button>
        {menu && (
          <div className="menu"><div className="card">
            <div className="eyebrow">Signed in as {me?.username}{me?.isAdmin ? ' · admin' : ''}</div>
            <Preferences/>
            <hr className="rule" />
            <a href="#/chronicle">Chronicle</a> · <a href={`#/nation/${n.id}`}>My nation page</a> · <a href="#/rules">Rules</a> · <a href="#/account">Account</a>
            {!world.outcome && <div style={{ marginTop: '0.6rem' }}><button className="btn small" onClick={() => { setMenu(false); setFlagOpen(true); }}>Change flag</button></div>}
            <hr className="rule" />
            {(me?.isAdmin || world.settings.openTick) && (
              <>
                <button className="btn small danger" onClick={resolveNow}>Resolve day {world.day} now</button>
                <p className="muted" style={{ fontSize: '0.78rem' }}>Testing tool: runs the daily tick immediately for the whole world.</p>
              </>
            )}
            {me?.isAdmin && !world.settings.manual && <TickSettings />}
            {me?.moderates && <button className="btn small" style={{ marginTop: '0.6rem' }} onClick={() => { setMenu(false); setAdminOpen(true); }}>{me.isAdmin ? 'Admin tools' : 'Players and reports'}{my.openReports > 0 ? ` (${my.openReports} ${my.openReports === 1 ? 'report' : 'reports'})` : me.isAdmin ? ': players, days, units…' : ''}</button>}
            <hr className="rule" />
            <button className="btn small ghost" onClick={async () => { await api.call('logout'); await refreshMe(); go('/'); }}>Log out</button>
          </div></div>
        )}
      </header>

      {flagOpen && <FlagDialog nation={n} onClose={() => setFlagOpen(false)} />}
      {adminOpen && me?.moderates && (
        <AdminPanel region={region ?? selected} onClose={() => setAdminOpen(false)} onChanged={async () => { await refreshWorld(); await loadMine(); }} />
      )}

      <aside className={`rail ${leftOpen ? '' : 'closed'}`}>
        <div className="railtabs">
          {[['orders', 'Orders'], ['nations', 'Nations'], ['history', 'History'], ['region', 'Region']].map(([k, label]) => (
            <button key={k} className={left === k ? 'on' : ''} aria-pressed={left === k} onClick={() => { setLeft(k); setLeftOpen(true); }}>{label}</button>
          ))}
          <button className="collapse" onClick={() => setLeftOpen(!leftOpen)} aria-label={leftOpen ? 'Collapse panel' : 'Open panel'}><Icon name={leftOpen ? 'chev-left' : 'chev-right'} size={16} /></button>
        </div>
        <div className="railbody">
          {left === 'orders' && <OrdersTab my={my} units={myUnits} orders={orders} selected={selected} world={world}
            actions={<div className="orderExtras">
              {world.lastDay >= n.foundedDay && <>
                <button className="btn small" onClick={() => setBriefing(x => x + 1)}><Icon name="scroll" size={16}/>{setup.quick ? 'Turn' : 'Daily'} report</button>
                <button title="Fill empty slots with legal orders from the previous turn" className="btn small" disabled={!reusable.length || !!replay} onClick={() => {
                  const next = new Map(orders);
                  for (const o of reusable) next.set(o.unit, o);
                  commit(next); finish();
                }}>Repeat orders ({reusable.length})</button>
              </>}
              {n.capital === null && <button className="btn small" onClick={() => setLeft('region')}>Choose a new capital</button>}
            </div>}
            onSelect={(r) => { setSelected(r); setMode('move'); setHelper(null); g.current?.flyTo(r); }}
            onHoldAll={() => { const m = new Map(orders); myUnits.forEach((u) => { if (!m.has(u.region)) m.set(u.region, { kind: 'hold', unit: u.region }); }); commit(m); }}
            onClear={(r) => { const m = new Map(orders); m.delete(r); commit(m); }}
            onStanding={async (s) => { try { const r: any = await api.call('setStanding', s); setMy({ ...my, standing: r }); } catch (e: any) { toast(e.message); } }} />}
          {left === 'nations' && <NationsTab myId={n.id} muted={my.muted ?? []} onMuted={loadMine} onMessage={(id) => { setOpenDm(id); setMPanel("right"); setRightOpen(true); }} onLocate={(r) => g.current?.flyTo(r, 2.4)} />}
          {left === 'history' && <HistoryTab myId={n.id} replay={replay} onReplay={(r) => { setReplay(r); finish(); }} />}
          {left === 'region' && <>
            <MapNotes region={region} markers={my.pins ?? {}} id={n.id} locate={locate} update={pins => setMy(m => m?.nation ? { ...m, pins } : m)} />
            <RegionTab region={region} locate={locate} />
          </>}
        </div>
      </aside>

      <main className="stagewrap">
        <GlobeHost onReady={(v) => {
          v.setLabels(labels);
          g.current = v;
          v.setEra(era.id);
          v.setMine(n.id);
          v.setWorld(world.owner, world.nations, world.units);
          v.onClick = (r) => { v.ping(r); handlers.current.onRegionClick(r); };
          v.onDrag = (a, b) => handlers.current.onDrag(a, b);
          v.canDragFrom = (r) => handlers.current.canDrag(r);
          v.onHover = (r, x, y) => setHover(r === null ? null : { r, x, y });
          const home = n.capital ?? n.home[0];
          if (home !== undefined) setTimeout(() => v.flyTo(home, 2.5), 50);
          v.setArrows([...orders.values()].map((o) => toArrow(o, ORDER_COLOR[o.kind], false)));
        }} />
        {replay && <div className="banner">Replay of {turnWord(setup).toLowerCase()} {replay.day} · <button className="btn small" onClick={() => g.current?.animateFrom(replay.before, movesOf(replay))}>Play again</button> <button className="btn small ghost" onClick={() => setReplay(null)}>Back to {setup.quick ? 'this turn' : 'today'}</button></div>}
        {!replay && my.protected && !sel && !hideProt && tour === null && (
          <div className="banner">Free cities are fair game. Direct attacks between you and other nations are blocked until day {n.protectedUntil}.
            <button className="x" aria-label="Dismiss" onClick={() => { prefs.set('ob-prot-seen', String(n.protectedUntil)); setHideProt(true); }}><Icon name="x" size={14} /></button>
          </div>
        )}
        {hover && hoverRegion && (
          <div className="tooltip" style={{ left: hover.x, top: hover.y }}>
            <div className="tt-head"><b>{hoverRegion.name}</b><span className="muted">{hoverRegion.type === 'sea' ? hoverRegion.terrain === 'deep' ? 'Open sea' : 'Coastal waters' : cap(hoverRegion.terrain)}{hoverRegion.holding ? ', holding' : ''}</span></div>
            {ownerOf(hover.r) ? (
              <div className="tt-owner" style={{ ['--nc' as any]: ownerOf(hover.r)!.color }}>
                <Flag flag={ownerOf(hover.r)!.flag} width={22} /><span>{ownerOf(hover.r)!.name}</span>{ownerOf(hover.r)!.id === n.id && <span className="pill you">You</span>}
              </div>
            ) : hoverRegion.holding ? <div className="tt-owner free">Free city, open to anyone</div> : null}
            {mode === 'move' && targets.includes(hover.r) && <div className="outcome">
              {!hoverUnit ? 'Open now. A rival move of equal strength would bounce.' :
                hoverUnit.nation === myId ? 'Your unit must leave for this move to succeed.' :
                'A lone attack ties a basic defence. Add support to beat a holding unit.'}
            </div>}
            {hoverUnit && <div className="tt-unit">{hoverUnit.nation === 0 ? <Icon name="holding" size={14} /> : <UnitToken era={era.id} unit={specOf(era, hoverUnit)} color={nation(hoverUnit.nation)?.color} size={30} />}{hoverUnit.nation === 0 ? 'Garrison' : `${specOf(era, hoverUnit).name}${hoverUnit.held && rules?.holdBonus?.(hoverUnit) ? ' (dug in)' : ''} of ${hoverUnit.nation === n.id ? 'yours' : nation(hoverUnit.nation)?.name}`}</div>}
          </div>
        )}
        <div className="maptools" role="toolbar" aria-label="Map">
          <button className="zoom" title="Zoom in" aria-label="Zoom in" onClick={() => g.current?.camera.position.multiplyScalar(0.85)}><Icon name="plus" /></button>
          <button className="zoom" title="Zoom out" aria-label="Zoom out" onClick={() => g.current?.camera.position.multiplyScalar(1.15)}><Icon name="minus" /></button>
          <span className="div" />
          <button title={flat ? 'Globe (F)' : 'Flat map (F)'} aria-label={flat ? 'Show globe' : 'Show flat map'} onClick={toggleFlat}><Icon name={flat ? 'globe' : 'map'} /></button>
          <button title={labels ? 'Hide map labels' : 'Show map labels'} aria-label="Map labels" aria-pressed={labels} onClick={()=>{
            g.current?.setLabels(!labels);
            prefs.set('ob-labels',labels?'0':'1');
            setLabels(!labels);
          }}><Tags size={18}/></button>
          <button title="Back to my homeland" aria-label="Back to my homeland" onClick={() => g.current?.flyTo(n.capital ?? n.home[0], 2.4)}><Icon name="home" /></button>
          <span className="div" />
          <button disabled={!!replay} title="Map layers" aria-label="Map layers" aria-expanded={layers} onClick={() => { setLayers(!layers); setHelp(false); }}><Layers size={18}/></button>
          <button title="Map key and shortcuts"  aria-label="Map key and shortcuts" className={help ? 'on' : ''} onClick={() => { setLayers(false); setHelp(!help); }}><Icon name="info" /></button>
        </div>
        {tour !== null && !replay && (() => {
          const steps: [string, string][] = [
            [`This is ${n.name}`, 'Your units wear a gold ring and your borders have a bright inner edge. Hover any region to see who owns it. The house button on the right always brings you back here.'],
            ['Give each unit an order', 'Select a unit on the map or in Orders. Pick a highlighted region or use Choose destination. The order bar shows the actions available to that unit.'],
            ['Take a free city', 'Free cities have one guard. Move one unit in and have a second unit support that move. Two beats one, and the city is yours.'],
            ['Seal your orders', `Press Seal at the top. Units without orders hold. ${timing}`],
            ['The manual is always here', 'Open the Game Manual whenever you are unsure. You can also press the ? key. It has every rule and a battle you can try out.'],
          ];
          const [title, text] = steps[tour];
          return (
            <div className={`tourcard ${tour >= 3 ? 'up' : ''}`} role="dialog" aria-label="Quick tour">
              <div className="tc-top"><small>{tour + 1} of {steps.length}</small><button className="x" onClick={endTour} aria-label="Skip the tour"><Icon name="x" size={14} /></button></div>
              <b>{title}</b>
              <p>{text}</p>
              <div className="tc-actions">
                {tour > 0 && <button className="btn small ghost" onClick={() => setTour(tour - 1)}>Back</button>}
                {tour < steps.length - 1
                  ? <button className="btn small primary" onClick={() => { const t = tour + 1; setTour(t); if (t === 1 && n.home[0] !== undefined) g.current?.flyTo(n.home[0], 2.2); }}>Next</button>
                  : <button className="btn small primary" onClick={endTour}>Start playing</button>}
              </div>
            </div>
          );
        })()}
        {manual && <ManualDrawer chapter={chapter} setChapter={setChapter} onClose={() => setManual(false)} onTour={() => { setManual(false); setTour(0); if (n.home[0] !== undefined) g.current?.flyTo(n.home[0], 2.5); }} />}
        {layers && <div className="helpcard layers" role="dialog" aria-label="Map layers">
          <label>Map view<select value={layer} onChange={e => setLayer(e.target.value as Overlay['layer'])}>
            <option value="atlas">Atlas</option><option value="political">Political borders</option>
            <option value="terrain">Terrain</option><option value="holdings">Holdings</option><option value="military">Military units</option>
          </select></label>
          <label><input type="checkbox" checked={showMissing} onChange={() => setShowMissing(!showMissing)}/> Highlight unordered units</label>
          <label><input type="checkbox" checked={changes} onChange={() => setChanges(!changes)}/> Show border changes</label>
          <p>Green + gained · Red − lost · Grey ↔ other changes</p>
          <p>★ Capital · Add private pins in Region.</p>
          <button className="btn small" onClick={() => setLayers(false)}>Done</button>
        </div>}
        {help && (
          <div className="helpcard" role="dialog" aria-label="Map key and shortcuts">
            <h4>On the map</h4>
            <div className="keygrid">
              <span>★</span><span>National capital</span>
              <svg width="16" height="16"><circle cx="8" cy="8" r="5" fill="none" stroke={INK} strokeWidth="1.6" /></svg><span>Holding (a city that counts for supply)</span>
              {roster(era, setup.complexity).map((u) => <Fragment key={u.id}><UnitToken era={era.id} unit={u} color={n.color} size={30} /><span><b>{u.name}</b>, {u.about.charAt(0).toLowerCase() + u.about.slice(1)}</span></Fragment>)}
              <svg width="16" height="16"><path d="M5 14V6l3-2 3 2v8z" fill="#c9ced3" stroke={INK} /></svg><span>Free city garrison</span>
            </div>
            <h4>Shortcuts</h4>
            <div className="keygrid">
              <span className="kbd">N</span><span>Next unit without orders</span>
              <span className="kbd">H M S</span><span>Hold, move, support</span>
              {rules?.convoys !== false && <><span className="kbd">C</span><span>Convoy with a ship at sea</span></>}
              <span className="kbd">Esc</span><span>Close help or deselect</span>
              <span className="kbd">Z</span><span>Undo</span>
              <span className="kbd">F</span><span>Globe or flat map</span>
              <span className="kbd">Space</span><span>Seal or unseal</span>
              <span className="kbd">?</span><span>Game Manual</span>
            </div>
          </div>
        )}
        {!replay && (
          <div className={`commandbar ${sel ? 'active' : ''}`} aria-live="polite">
            {sel ? (
              <>
                <div className="what">
                  <UnitToken key={sel.region} era={era.id} unit={specOf(era, sel)} color={n.color} size={48} />
                  <span>
                    <b title={specOf(era, sel).about}>{specOf(era, sel).name} in {map.regions[sel.region].name}</b>
                    <small>
                      {(mode === 'support' || mode === 'convoy') && <span className="stepno">Step {helper === null ? 1 : 2} of 2</span>}
                      {barText}
                    </small>
                  </span>
                </div>
                {mode && targets.length > 0 && <select className="target-picker" aria-label="Choose order target" value=""
                  onChange={e=>onRegionClick(Number(e.target.value))}>
                  <option disabled value="">{mode === 'move' || helper !== null ? 'Choose destination' : 'Choose unit'}</option>
                  {targets.map(id => {
                    const unit = unitAt.get(id);
                    const label = unit ? unit.nation === 0 ? 'garrison' : nation(unit.nation)?.name : 'empty';
                    return <option key={id} value={id}>{map.regions[id].name} · {id === helper ? 'support hold' : label}</option>;
                  })}
                </select>}
                <div className="seg" role="group" aria-label="Order">
                  {([
                    ['hold', 'Hold', 'H', () => setOrder({ kind: 'hold', unit: sel.region })],
                    ['move', 'Move', 'M', () => { setMode('move'); setHelper(null); }],
                    ['support', 'Support', 'S', () => { setMode('support'); setHelper(null); }],
                    ...(rules?.convoys !== false && sel.type === 'fleet' && map.regions[sel.region].type === 'sea' ? [['convoy', 'Convoy', 'C', () => { setMode('convoy'); setHelper(null); }]] : []),
                  ] as [string, string, string, () => void][]).map(([k, label, key, fn]) => (
                    <button key={k} className={`ord-${k} ${mode === k ? 'on' : ''}`} onClick={fn} title={`${label} (${key})`} aria-pressed={mode === k}>
                      <Icon name={k} size={16} />{label}<span className="kbd">{key}</span>
                    </button>
                  ))}
                </div>
                <button className="close" onClick={finish} title="Done (Esc)" aria-label="Done with this unit"><Icon name="x" size={16} /></button>
              </>
            ) : (
              <>
                <div className="what">
                  {missing ? <UnitToken era={era.id} unit={basicUnit(era, 'legion')} color={n.color} size={44} /> : <span className="unitbadge idle"><Icon name="seal" size={22} /></span>}
                  <span>
                    <b>{missing ? `${missing} of ${myUnits.length} units still need orders` : myUnits.length ? 'Every unit has an order' : 'No units on the board'}</b>
                    <small>{lastSet && Date.now() - lastSet.at < 6000 ? `Order set: ${lastSet.text}.` : missing ? 'Pick one of your units on the map, or go through them in order.' : my.ready ? 'Your orders are sealed. You can change them until the turn ends.' : 'Seal your orders when you are happy with them.'}</small>
                  </span>
                </div>
                {missing > 0 && <button className="btn small primary" onClick={() => { const u = myUnits.find((x) => !orders.has(x.region)); if (u) { setSelected(u.region); setMode('move'); setHelper(null); g.current?.flyTo(u.region); } }}>Give orders</button>}
                {missing === 0 && !my.ready && myUnits.length > 0 && <button className="btn small primary" onClick={toggleReady}>Seal my orders</button>}
              </>
            )}
            {undo.length > 0 && <button className="btn small ghost undo" onClick={doUndo} title="Undo (Z)"><Undo2 size={14}/>Undo</button>}
          </div>
        )}
      </main>

      <aside className={`rail right ${rightOpen ? '' : 'closed'}`}>
        <div className="railtabs">
          <button className="collapse" onClick={() => setRightOpen(!rightOpen)} aria-label={rightOpen ? 'Collapse chat' : 'Open chat'}><Icon name={rightOpen ? 'chev-right' : 'chat'} size={16} /></button>
          <button className="on" onClick={()=>setRightOpen(!rightOpen)}><Icon name="chat" size={14} />Diplomacy{my.unread > 0 && <span className="pill" style={{ marginLeft: 4, color: 'var(--oxblood)' }}>{my.unread}</span>}</button>
        </div>
        <div className="railbody"><Chat myId={n.id} muted={my.muted ?? []} onMuted={loadMine} openDm={openDm} onOpened={() => setOpenDm(null)} /></div>
      </aside>

      <footer className="orderbar show-sm">
        <button className={`btn small ${mPanel === 'left' ? 'primary' : 'ghost'}`} onClick={() => { setMPanel('left'); setLeft('orders'); setLeftOpen(true); }}>Orders</button>
        <button className={`btn small ${mPanel === 'right' ? 'primary' : 'ghost'}`} onClick={() => { setMPanel('right'); setRightOpen(true); }}>Chat{my.unread ? ` (${my.unread})` : ''}</button>
      </footer>
    </div>
  );
}

function TickSettings() {
  const { api, world, toast, refreshWorld } = useApp();
  const s = world!.settings;
  const [hour, setHour] = useState(s.tickHourUtc);
  const [every, setEvery] = useState(s.tickEveryMinutes);
  const [minute, setMinute] = useState(s.tickMinuteUtc);
  const save = async () => { try { await api.call('setTickSchedule', { hour, minute, everyMinutes: every }); await refreshWorld(); toast('Schedule saved.'); } catch (e: any) { toast(e.message); } };
  return (
    <div style={{ marginTop: '0.6rem' }}>
      <div className="eyebrow">World schedule (admin)</div>
      <div className="row2" style={{ marginTop: '0.4rem' }}>
        <label style={{ margin: 0 }}>Daily tick, UTC hour<input type="number" min={0} max={23} value={hour} onChange={(e) => setHour(Number(e.target.value))} /></label>
        <label style={{ margin: 0 }}>UTC minute<input type="number" min={0} max={59} value={minute} onChange={(e) => setMinute(Number(e.target.value))} /></label>
        <label style={{ margin: 0 }}>Interval in minutes<input type="number" min={0} value={every} onChange={(e) => setEvery(Number(e.target.value))} /></label>
      </div>
      <p className="muted" style={{ fontSize: '0.75rem' }}>Set the interval to 0 for a daily turn at the UTC time above. An interval of 720 means every 12 hours.</p>
      <button className="btn small" onClick={save}>Save schedule</button>
    </div>
  );
}

function toArrow(o: Order, color: string, failed: boolean): Arrow {
  switch (o.kind) {
    case 'hold': return { kind: 'hold', from: o.unit, to: o.unit, color, failed };
    case 'move': return { kind: 'move', from: o.unit, to: o.to, color, failed };
    case 'support': return o.to === undefined ? { kind: 'support', from: o.unit, to: o.target, color, failed } : { kind: 'support', from: o.unit, to: o.to, via: o.target, color, failed };
    case 'convoy': return { kind: 'convoy', from: o.target, to: o.to, color, failed, faint: true };
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export type { Unit };
