import { useEffect, useMemo, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Shuffle, Undo2 } from 'lucide-react';
import { useApp, type PublicNation } from '../state.tsx';
import { Emblem, Flag } from '../flagart.tsx';
import {
  COUNTS, EMBLEMS, FLAG_COLORS, PATTERNS, PLACES, SIZES, emblemHidden, randomFlag, sanitizeFlag, slotsOf, suggestFlags, withPattern,
  type Flag as FlagSpec, type Slot,
} from '../../shared/flags.ts';
import { mulberry32 } from '../../shared/rng.ts';

const SLOT_NAMES: Record<Slot, string> = { field: 'Background', second: 'Second', third: 'Third', chargeColor: 'Emblem' };

export function FlagMaker({ flag, onChange, color, culture, name }: {
  flag: FlagSpec; onChange: (f: FlagSpec) => void; color: string; culture: string; name: string;
}) {
  const [tab, setTab] = useState('ideas');
  const [slot, setSlot] = useState<Slot>('field');
  const [past, setPast] = useState<FlagSpec[]>([]);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const dragging = useRef(false); // a drag through the custom colour box counts as one change
  const ideas = useMemo(() => suggestFlags(mulberry32(seed), culture, color), [seed, culture, color]);
  const slots = slotsOf(flag);
  const active = slots.includes(slot) ? slot : 'field';

  const change = (f: FlagSpec, sameDrag = false) => {
    if (!sameDrag) { dragging.current = false; setPast((p) => [...p.slice(-49), flag]); }
    onChange(f);
  };
  const undo = () => { onChange(past[past.length - 1]); setPast(past.slice(0, -1)); dragging.current = false; };
  const choose = <T extends string>(label: string, all: Record<T, string>, value: T, key: 'place' | 'size' | 'count') => (
    <div className="flagRow" role="group" aria-label={label}><span>{label}</span>
      <div className="flagSeg">{(Object.keys(all) as T[]).map((k) => <button type="button" key={k} aria-pressed={k === value} onClick={() => change({ ...flag, [key]: k })}>{all[k]}</button>)}</div>
    </div>
  );
  const isColor = (c: string) => flag[active]?.toLowerCase() === c.toLowerCase();
  return (
    <div className="flagMaker">
      <div className="flagTop">
        <div className="flagStage" title="Click a part of the flag to change its colour">
          <Flag flag={flag} width="100%" onPart={(s) => { setSlot(s); setTab('colours'); }} />
        </div>
        <div className="flagSide">
          <p className="flagSample"><Flag flag={flag} width={36} /><Flag flag={flag} width={18} /><span>{name || 'Your nation'}</span></p>
          <button type="button" className="btn small" onClick={() => change(randomFlag(Math.random, color))}><Shuffle size={16} aria-hidden /> Shuffle</button>
          <button type="button" className="btn small" disabled={!past.length} onClick={undo}><Undo2 size={16} aria-hidden /> Undo</button>
        </div>
      </div>
      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className="flagTabs" aria-label="Parts of the flag">
          {[['ideas', 'Ideas'], ['pattern', 'Pattern'], ['emblem', 'Emblem'], ['colours', 'Colours']].map(([v, l]) => <Tabs.Trigger key={v} value={v}>{l}</Tabs.Trigger>)}
        </Tabs.List>
        <Tabs.Content value="ideas">
          <div className="flagIdeas">{ideas.map((f, i) => (
            <button type="button" key={i} aria-label={`Idea ${i + 1}: ${PATTERNS[f.division].name}${f.charge === 'none' ? '' : `, ${EMBLEMS[f.charge]}`}`} aria-pressed={f === flag} onClick={() => change(f)}><Flag flag={f} width="100%" /></button>
          ))}</div>
          <button type="button" className="btn small ghost" onClick={() => setSeed(seed + 1)}>Show six more</button>
        </Tabs.Content>
        <Tabs.Content value="pattern">
          <p className="flagPicked">{PATTERNS[flag.division].name}</p>
          <div className="flagGrid">{Object.keys(PATTERNS).map((p) => (
            <button type="button" key={p} title={PATTERNS[p].name} aria-label={PATTERNS[p].name} aria-pressed={p === flag.division} onClick={() => change(withPattern(flag, p))}>
              <Flag flag={{ ...withPattern(flag, p), charge: 'none' }} width="100%" />
            </button>
          ))}</div>
        </Tabs.Content>
        <Tabs.Content value="emblem">
          <p className="flagPicked">{EMBLEMS[flag.charge]}</p>
          <div className="flagGrid emblems">{Object.keys(EMBLEMS).map((e) => (
            <button type="button" key={e} title={EMBLEMS[e]} aria-label={EMBLEMS[e]} aria-pressed={e === flag.charge} onClick={() => change({ ...flag, charge: e })}>
              {e === 'none' ? 'None' : <Emblem id={e} size={26} />}
            </button>
          ))}</div>
          {flag.charge !== 'none' && <>
            {choose('How many', COUNTS, flag.count ?? 'one', 'count')}
            {choose('Size', SIZES, flag.size ?? 'medium', 'size')}
            {choose('Place', PLACES, flag.place ?? 'centre', 'place')}
          </>}
        </Tabs.Content>
        <Tabs.Content value="colours">
          <div className="flagSlots" role="group" aria-label="Part to colour">{slots.map((s) => (
            <button type="button" key={s} aria-pressed={s === active} onClick={() => setSlot(s)}><i style={{ background: flag[s] ?? '#ffffff' }} />{SLOT_NAMES[s]}</button>
          ))}</div>
          <div className="swatches" role="group" aria-label={`${SLOT_NAMES[active]} colour`}>
            {!Object.hasOwn(FLAG_COLORS, color) && <button type="button" className={`swatch ${isColor(color) ? 'on' : ''}`} style={{ background: color }} title="Your colour on the map" aria-label="Your colour on the map" aria-pressed={isColor(color)} onClick={() => change({ ...flag, [active]: color })} />}
            {Object.entries(FLAG_COLORS).map(([c, label]) => <button type="button" key={c} className={`swatch ${isColor(c) ? 'on' : ''}`} style={{ background: c }} title={label} aria-label={label} aria-pressed={isColor(c)} onClick={() => change({ ...flag, [active]: c })} />)}
            <input type="color" className="flagCustom" title="Any other colour" aria-label="Any other colour" value={flag[active] ?? '#ffffff'}
              onChange={(e) => { const same = dragging.current; change({ ...flag, [active]: e.target.value }, same); dragging.current = true; }} onBlur={() => { dragging.current = false; }} />
          </div>
        </Tabs.Content>
      </Tabs.Root>
      {emblemHidden(flag) && <p className="flagWarn" role="status">The emblem is close in colour to what is behind it, so it gets a dark outline. <button type="button" onClick={() => { setSlot('chargeColor'); setTab('colours'); }}>Change its colour</button></p>}
    </div>
  );
}

/** Lets a player redesign the flag of a nation they already lead. */
export function FlagDialog({ nation, onClose, onSaved }: { nation: PublicNation; onClose: () => void; onSaved?: (f: FlagSpec) => void }) {
  const { api, refreshWorld, toast } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [flag, setFlag] = useState<FlagSpec>(() => sanitizeFlag(nation.flag, nation.color));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const saved = await api.call<FlagSpec>('setFlag', { flag });
      onSaved?.(saved);
      await refreshWorld();
      toast('Your new flag is flying.');
      onClose();
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <dialog className="brief flagDialog" ref={dialog} aria-label="Change flag" onClose={onClose}>
      <h2>Change flag</h2>
      <FlagMaker flag={flag} onChange={setFlag} color={nation.color} culture={nation.culture} name={nation.name} />
      {err && <div className="error" role="alert">{err}</div>}
      <div className="flagActions">
        <button className="btn primary" disabled={busy} onClick={save}>Save flag</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </dialog>
  );
}
