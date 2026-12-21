// Historical eras. Each era renames the two basic pieces (a land unit and a ship), adds its own
// special units, and switches on a few period rules. Everything an era changes is expressed as
// unit abilities, so the one adjudicator in engine.ts handles every era.
import type { UnitType } from './mapgen.ts';

export type EraId = 'classical' | 'medieval' | 'gunpowder' | 'napoleonic' | 'industrial' | 'ww1' | 'ww2' | 'coldwar';
export type Complexity = 'simple' | 'standard' | 'advanced';
/** basic units exist at every complexity, standard ones from Standard up, advanced ones only in Advanced. */
export type Tier = 'basic' | 'standard' | 'advanced';
export type UnitIcon = 'foot' | 'horse' | 'gun' | 'siege' | 'bow' | 'ship' | 'sub' | 'carrier' | 'tank' | 'plane' | 'heli';

export interface UnitSpec {
  id: string; name: string; base: UnitType; tier: Tier; icon: UnitIcon;
  /** One line for the build menu and the briefing. */
  about: string;
  /** +strength when attacking anywhere / on open ground (plains, steppe, desert, tundra) / at sea. */
  attack?: number; attackOpen?: number; attackSea?: number;
  /** +strength when not moving. */
  defend?: number;
  /** Can support into regions this many steps away (default: only regions it could move to). */
  range?: number;
  /** Its support counts double against a city (a holding). */
  siege?: boolean;
  /** Moves two regions through an empty region that no rival owns. */
  blitz?: boolean;
  /** Ships that must stay in coastal waters (no deep ocean). */
  coastal?: boolean;
  /** Aircraft: based on land you own, move only between your own regions, support over land and sea, never carried by convoy. */
  air?: boolean;
  /** Can be raised only from this day on. */
  unlockDay?: number;
}

export type RuleId = 'roads' | 'castles' | 'forts' | 'railways' | 'trenches';
export interface EraRule { id: RuleId; tier: Tier; name: string; text: string }

export interface Era {
  id: EraId; name: string; years: string; wars: string;
  /** Short line for the era card. */
  summary: string;
  /** The briefing: the weapons of the period. */
  weaponry: string;
  units: UnitSpec[];
  rules: EraRule[];
}

const RULES: Record<RuleId, Omit<EraRule, 'tier'>> = {
  roads: { id: 'roads', name: 'Roads', text: 'Foot units can march two regions in one move along land you already own, if the region in between is empty.' },
  castles: { id: 'castles', name: 'Castles', text: 'A unit that stays in one of its nation\'s home cities defends with +1.' },
  forts: { id: 'forts', name: 'Star forts', text: 'A unit that stays in a city (any holding) defends with +1. Siege guns count double against cities.' },
  railways: { id: 'railways', name: 'Railways', text: 'Foot units can travel any distance through a chain of empty regions you own, ending in a region you own.' },
  trenches: { id: 'trenches', name: 'Trenches', text: 'A unit that held its ground the day before is dug in and defends with +1.' },
};
const rule = (id: RuleId, tier: Tier): EraRule => ({ ...RULES[id], tier });

export const ERAS: Era[] = [
  {
    id: 'classical', name: 'Classical', years: '500 BC – AD 400', wars: 'Greco-Persian Wars, Punic Wars, Roman conquests',
    summary: 'Legions, phalanxes and oared warships hugging the coast.',
    weaponry: 'Bronze and iron spears, short swords and large shields. Phalanxes and Roman legions fought in tight formations. Triremes were oared warships that rammed each other and rarely left sight of land.',
    units: [
      { id: 'legion', name: 'Legion', base: 'legion', tier: 'basic', icon: 'foot', about: 'Heavy infantry. Moves on land.' },
      { id: 'trireme', name: 'Trireme', base: 'fleet', tier: 'basic', icon: 'ship', coastal: true, about: 'Oared warship. Coastal waters only, never the deep ocean.' },
      { id: 'cavalry', name: 'Cavalry', base: 'legion', tier: 'standard', icon: 'horse', attackOpen: 1, about: '+1 attacking open ground (plains, steppe, desert, tundra).' },
      { id: 'siege', name: 'Siege engine', base: 'legion', tier: 'advanced', icon: 'siege', siege: true, about: 'Its support counts double against a city.' },
    ],
    rules: [rule('roads', 'standard')],
  },
  {
    id: 'medieval', name: 'Medieval', years: '800 – 1450', wars: 'Crusades, Hundred Years\' War',
    summary: 'The classic game: legions and fleets, with knights and castles in Advanced.',
    weaponry: 'Swords, lances, longbows and crossbows. Armoured knights on horseback, stone castles, and cogs and longships carrying troops along coasts and rivers.',
    units: [
      { id: 'legion', name: 'Legion', base: 'legion', tier: 'basic', icon: 'foot', about: 'Men-at-arms. Moves on land.' },
      { id: 'fleet', name: 'Fleet', base: 'fleet', tier: 'basic', icon: 'ship', about: 'Cogs and longships. Moves at sea and along coasts.' },
      { id: 'knights', name: 'Knights', base: 'legion', tier: 'advanced', icon: 'horse', attackOpen: 1, about: '+1 attacking open ground, no bonus in hills, forests or mountains.' },
      { id: 'longbow', name: 'Longbowmen', base: 'legion', tier: 'advanced', icon: 'bow', range: 2, about: 'Can support attacks up to two regions away.' },
      { id: 'trebuchet', name: 'Trebuchet', base: 'legion', tier: 'advanced', icon: 'siege', siege: true, about: 'Its support counts double against a city.' },
    ],
    rules: [rule('castles', 'advanced')],
  },
  {
    id: 'gunpowder', name: 'Gunpowder & Sail', years: '1500 – 1750', wars: 'Thirty Years\' War, Anglo-Spanish War',
    summary: 'Musketeers, star forts and galleons that cross any ocean.',
    weaponry: 'Matchlock and flintlock muskets, pikes, bronze cannon and angled star forts. Tall-masted galleons crossed oceans and fired broadsides.',
    units: [
      { id: 'musketeers', name: 'Musketeers', base: 'legion', tier: 'basic', icon: 'foot', about: 'Pike and shot. Moves on land.' },
      { id: 'galleon', name: 'Galleon', base: 'fleet', tier: 'basic', icon: 'ship', about: 'Ocean-going warship. Can support attacks on coasts.' },
      { id: 'cavalry', name: 'Cavalry', base: 'legion', tier: 'standard', icon: 'horse', attackOpen: 1, about: '+1 attacking open ground.' },
      { id: 'cannon', name: 'Cannon', base: 'legion', tier: 'advanced', icon: 'gun', siege: true, about: 'Its support counts double against a city, cancelling a fort.' },
    ],
    rules: [rule('forts', 'standard')],
  },
  {
    id: 'napoleonic', name: 'Napoleonic', years: '1792 – 1815', wars: 'Napoleonic Wars',
    summary: 'Line infantry, fast hussars, horse artillery and ships of the line.',
    weaponry: 'Flintlock muskets with bayonets, massed field artillery, light cavalry, and ships of the line carrying up to 100 guns.',
    units: [
      { id: 'line', name: 'Line infantry', base: 'legion', tier: 'basic', icon: 'foot', about: 'Musket and bayonet. Moves on land.' },
      { id: 'shipline', name: 'Ship of the line', base: 'fleet', tier: 'basic', icon: 'ship', about: 'Moves at sea and along coasts.' },
      { id: 'hussars', name: 'Hussars', base: 'legion', tier: 'standard', icon: 'horse', blitz: true, about: 'Forced march: can move two regions through an empty region no rival owns.' },
      { id: 'horseart', name: 'Horse artillery', base: 'legion', tier: 'advanced', icon: 'gun', range: 2, about: 'Can support attacks up to two regions away.' },
    ],
    rules: [rule('roads', 'advanced')],
  },
  {
    id: 'industrial', name: 'Industrial', years: '1850 – 1870', wars: 'Crimean War, American Civil War',
    summary: 'Rifles, railways, telegraphs and the first ironclads.',
    weaponry: 'Rifled muskets and early repeaters that made frontal charges deadly, rifled cannon, the telegraph, railways and steam-powered ironclad warships.',
    units: [
      { id: 'riflemen', name: 'Riflemen', base: 'legion', tier: 'basic', icon: 'foot', about: 'Rifled muskets. Moves on land.' },
      { id: 'ironclad', name: 'Ironclad', base: 'fleet', tier: 'basic', icon: 'ship', attackSea: 1, about: 'Armoured steamship. +1 attacking at sea.' },
      { id: 'cavalry', name: 'Cavalry', base: 'legion', tier: 'standard', icon: 'horse', blitz: true, about: 'Raids: can move two regions through an empty region no rival owns.' },
      { id: 'rifledart', name: 'Rifled artillery', base: 'legion', tier: 'advanced', icon: 'gun', range: 2, about: 'Can support attacks up to two regions away.' },
    ],
    rules: [rule('railways', 'standard'), rule('trenches', 'advanced')],
  },
  {
    id: 'ww1', name: 'World War I', years: '1914 – 1918', wars: 'The Great War',
    summary: 'Trench lines, long-range artillery, U-boats, and tanks late in the war.',
    weaponry: 'Bolt-action rifles, machine guns, heavy artillery, barbed wire and poison gas on land; dreadnought battleships and U-boats at sea. Biplanes started as scouts, and tanks arrived in 1916 to break the trench lines.',
    units: [
      { id: 'infantry', name: 'Infantry', base: 'legion', tier: 'basic', icon: 'foot', about: 'Rifles and machine guns. Moves on land.' },
      { id: 'dreadnought', name: 'Dreadnought', base: 'fleet', tier: 'basic', icon: 'ship', about: 'Big-gun battleship. Moves at sea and along coasts.' },
      { id: 'artillery', name: 'Artillery', base: 'legion', tier: 'standard', icon: 'gun', range: 2, about: 'Can support attacks up to two regions away.' },
      { id: 'uboat', name: 'U-boat', base: 'fleet', tier: 'advanced', icon: 'sub', attackSea: 1, about: 'Submarine. +1 attacking at sea.' },
      { id: 'biplane', name: 'Biplane', base: 'legion', tier: 'advanced', icon: 'plane', air: true, range: 2, unlockDay: 15, about: 'From day 15. Supports up to two regions away over land or sea. Cannot capture.' },
      { id: 'tank', name: 'Tank', base: 'legion', tier: 'advanced', icon: 'tank', attack: 1, unlockDay: 30, about: 'From day 30. +1 attacking.' },
    ],
    rules: [rule('trenches', 'standard'), rule('railways', 'advanced')],
  },
  {
    id: 'ww2', name: 'World War II', years: '1939 – 1945', wars: 'Second World War',
    summary: 'Armoured blitz, air power, carriers and submarines.',
    weaponry: 'Semi-automatic rifles and submachine guns, tanks and mechanised divisions, dive bombers and fighters, aircraft carriers, submarines and paratroopers. Radio let armour and aircraft move together fast.',
    units: [
      { id: 'infantry', name: 'Infantry', base: 'legion', tier: 'basic', icon: 'foot', about: 'Moves on land.' },
      { id: 'destroyer', name: 'Destroyer', base: 'fleet', tier: 'basic', icon: 'ship', about: 'Moves at sea and along coasts.' },
      { id: 'armour', name: 'Armour', base: 'legion', tier: 'standard', icon: 'tank', blitz: true, attackOpen: 1, about: 'Blitz: can move two regions through an empty region no rival owns. +1 attacking open ground.' },
      { id: 'artillery', name: 'Artillery', base: 'legion', tier: 'advanced', icon: 'gun', range: 2, about: 'Can support attacks up to two regions away.' },
      { id: 'bomber', name: 'Fighter-bomber', base: 'legion', tier: 'advanced', icon: 'plane', air: true, range: 3, about: 'Supports up to three regions away over land or sea. Moves only over your own land. Cannot capture.' },
      { id: 'carrier', name: 'Carrier', base: 'fleet', tier: 'advanced', icon: 'carrier', range: 2, about: 'Its aircraft support up to two regions away.' },
      { id: 'submarine', name: 'Submarine', base: 'fleet', tier: 'advanced', icon: 'sub', attackSea: 1, about: '+1 attacking at sea.' },
    ],
    rules: [],
  },
  {
    id: 'coldwar', name: 'Cold War', years: '1947 – 1991', wars: 'Korean War, Vietnam War, proxy wars',
    summary: 'Mechanised armies, helicopters, jets and missile ships.',
    weaponry: 'Assault rifles, helicopters, jet fighters, guided missiles and nuclear-armed submarines. The superpowers rarely fought head-on; most wars were fought through allies and proxies. Nuclear weapons never appear as a unit.',
    units: [
      { id: 'mech', name: 'Mechanised infantry', base: 'legion', tier: 'basic', icon: 'foot', about: 'Moves on land.' },
      { id: 'frigate', name: 'Missile frigate', base: 'fleet', tier: 'basic', icon: 'ship', range: 2, about: 'Missiles support attacks up to two regions away.' },
      { id: 'heli', name: 'Helicopter', base: 'legion', tier: 'standard', icon: 'heli', blitz: true, about: 'Air assault: can move two regions through an empty region no rival owns.' },
      { id: 'jet', name: 'Jet fighter', base: 'legion', tier: 'advanced', icon: 'plane', air: true, range: 3, about: 'Supports up to three regions away over land or sea. Moves only over your own land. Cannot capture.' },
      { id: 'specops', name: 'Special forces', base: 'legion', tier: 'advanced', icon: 'foot', attack: 1, about: '+1 attacking.' },
    ],
    rules: [],
  },
];

export const DEFAULT_ERA: EraId = 'medieval';
export function eraById(id: string | undefined): Era { return ERAS.find((e) => e.id === id) ?? ERAS.find((e) => e.id === DEFAULT_ERA)!; }

const TIER_RANK: Record<Tier, number> = { basic: 0, standard: 1, advanced: 2 };
const LEVEL_RANK: Record<Complexity, number> = { simple: 0, standard: 1, advanced: 2 };
export const inPlay = (tier: Tier, c: Complexity) => TIER_RANK[tier] <= LEVEL_RANK[c];

/** The units a nation can raise in this era at this complexity. */
export function roster(era: Era, c: Complexity) { return era.units.filter((u) => inPlay(u.tier, c)); }
/** The era rules switched on at this complexity (Simple has none). */
export function activeRules(era: Era, c: Complexity) { return era.rules.filter((r) => inPlay(r.tier, c)); }
/** The basic piece of a base type: what an untyped unit is. */
export function basicUnit(era: Era, base: UnitType): UnitSpec { return era.units.find((u) => u.tier === 'basic' && u.base === base)!; }
/** The spec of a unit; a unit with no (or an unknown) kind is the era's basic piece of its base type. */
export function specOf(era: Era, u: { type: UnitType; kind?: string }): UnitSpec {
  return (u.kind ? era.units.find((s) => s.id === u.kind && s.base === u.type) : undefined) ?? basicUnit(era, u.type);
}
