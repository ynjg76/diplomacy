import { finish, pins, recordDay, type Pin, type Outcome, type Records } from './campaign.ts';
// The whole game service: accounts, the shared world, orders, the daily tick, chat.
// It works on one plain JSON database object so the same code runs on the Node server
// (persisted to disk) and in the browser demo (persisted to localStorage).
import type { GameMap, UnitType } from './mapgen.ts';
import { adjacentFor } from './mapgen.ts';
import { adjudicate, type Order, type OrderResult, type Unit } from './engine.ts';
import { bfs, checkOrder, describeOrder, explainFailure, type Ctx } from './rules.ts';
import { CULTURES, cultureById, channelKeys } from './names.ts';
import { mulberry32, pick, shuffle } from './rng.ts';
import { botOrders } from './bots.ts';
import { sanitizeFlag, suggestFlags, type Flag } from './flags.ts';
import { eraById, roster, specOf } from './eras.ts';
import { QUICK_MUSTER, QUICK_SEATS, duration, turnWord, type QuickSize } from './quick.ts';
import { hazardGap, mapFor, normalizeSetup, rulesFor, setupOf, SIZES, tracksHeld, type WorldSetup } from './setup.ts';
import { eraseEverywhere, handOver, personOf, pruneReports, purgeOf, REASONS, SAFETY_METHODS, sweep, type PlayerReport, type Reason, type Safety } from './safety.ts';

export const PROTECTION_DAYS = 3;
export const DORMANT_AFTER = 7;
export const MUSTER_EVERY = 7;

export const hazards = ['Meteor', 'Tornado', 'Hurricane', 'Blizzard', 'Tsunami'] as const;
export function forecast(map: GameMap, day: number, random = Math.random, gap: [number, number] = [5, 10]) {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)];
  const kind = pick(hazards);
  const eligible = map.regions.filter(r => {
    switch (kind) {
      case 'Hurricane': return r.type === 'sea' && Math.abs(r.lat) < 35;
      case 'Tsunami': return r.type === 'land' && r.coastal;
      case 'Blizzard': return r.type === 'land' && Math.abs(r.lat) > 45;
      case 'Tornado': return r.type === 'land' && !r.coastal;
      default: return r.type === 'land';
    }
  });
  const center = pick(eligible.length ? eligible : map.regions.filter(r => r.type === 'land'));
  const nearby = eligible.filter(r => center.adj.includes(r.id)).map(r => r.id);
  const count = kind === 'Meteor' ? 0 : kind === 'Tornado' ? 1 : 2;
  const regions = [center.id];
  while (nearby.length && regions.length <= count) regions.push(...nearby.splice(Math.floor(random()*nearby.length),1));
  return { kind, center: center.id, regions, day: day + gap[0] + Math.floor(random()*gap[1]) };
}

export interface Nation {
  capital?: number | null;
  former?: number[];
  records?: Records;
  pins?: Record<number, Pin>;
  id: number; name: string; motto: string; color: string; flag: Flag; culture: string;
  owner: string | null; bot: boolean;
  /** Who led it before an admin removed them and the computer took over. */
  formerOwner?: string;
  foundedDay: number; status: 'active' | 'dormant' | 'fallen';
  protectedUntil: number; lastOrdersDay: number; home: number[];
}
export interface User { id: string; username: string; email: string; hash: string; isAdmin: boolean; createdAt: number; nationId: number | null }
export interface Message { id: number; channel: string; from: number; body: string; at: number }
export interface Coalition { id: number; name: string; color: string; founder: number; members: number[]; invites: number[]; foundedDay: number }
export interface Standing { retreats: Record<number, number>; builds: { region: number; type: UnitType; kind?: string }[] }
export interface Capture { region: number; from: number; to: number }
export interface DayReport {
  changes?: Capture[];
  day: number; resolvedAt: number; muster: boolean;
  before: Unit[]; after: Unit[];
  /** why: a plain-language reason a failed order failed (reports from before it was added lack it). */
  results: (OrderResult & { text: string; why?: string })[];
  dislodged: { unit: Unit; to: number | null }[];
  captures: Capture[]; built: Unit[]; disbanded: Unit[];
  headlines: string[];
  holdings: Record<number, number>;
  /** Historical reports may include destruction from the original meteor. */
  impact?: { kind?: string; center: number; regions: number[]; destroyed: Unit[]; ruined: Capture[] };
}
export interface World {
  outcome?: Outcome;
  day: number; nextTickAt: number; units: Unit[]; owner: number[]; nations: Nation[]; nextNationId: number;
}
export interface Db extends Safety {
  worldName?: string;
  /** How this world was set up (era, map, size, complexity). Missing = Terra, Medieval, Standard. */
  setup?: WorldSetup;
  /** A quick game that is still gathering players. Removed when the host starts it. */
  lobby?: boolean;
  rooms?: { id: string; name: string; invite: string; db: Db }[];
  weather?: ReturnType<typeof forecast>;
  version: number; mapSeed: number;
  users: User[]; sessions: Record<string, string>;
  world: World; orders: Record<number, Order[]>; ready: Record<number, boolean>; standing: Record<number, Standing>;
  reports: DayReport[]; messages: Message[]; nextMessageId: number; coalitions: Coalition[]; nextCoalitionId: number;
  reads: Record<string, Record<string, number>>; // userId -> channel -> last read message id
  settings: {
    tickHourUtc: number; tickMinuteUtc: number; tickEveryMinutes: number; openTick: boolean;
    /** Every turn gets the full interval from the moment it opens, instead of ending on the clock. */
    rolling?: boolean;
    /** The day resolves only when the host resolves it (or every player seals). */
    manual?: boolean;
    /** Resolve the day as soon as every active player has sealed their orders. Missing = on. */
    autoResolve?: boolean;
    /** Emails that are made admins when they join. When set, the first player is not made admin automatically. */
    adminEmails?: string[];
  };
}

export interface Deps {
  now: () => number;
  hash: (password: string) => Promise<string>;
  verify: (password: string, hash: string) => Promise<boolean>;
  token: () => string;
  save: () => void;
}

/** Who is calling: a local session token (demo and cookie mode) or an identity the server has
 *  already verified, such as a Supabase Auth user id. */
export type Caller = string | { uid: string } | undefined;
export const USERNAME_RULE = /^[\w .-]{2,24}$/;

export class GameError extends Error {}
const fail = (m: string): never => { throw new GameError(m); };
const SUSPENDED = 'An admin has suspended your account.';

const PIGMENTS = ['#b8862f', '#3f7a6a', '#a3473a', '#3e5486', '#7a5a3a', '#c9a03b', '#6c5a86', '#4f7d3f', '#8a3b5c', '#2f6f86', '#9a6a2a', '#5a6f2f'];

export function newDb(map: GameMap, now: number, settings?: Partial<Db['settings']>): Db {
  const owner = new Array(map.regions.length).fill(0);
  const units: Unit[] = map.regions.filter((r) => r.holding).map((r) => ({ region: r.id, nation: 0, type: 'legion' as UnitType }));
  const db: Db = {
    version: 1, mapSeed: map.seed, users: [], sessions: {},
    world: { day: 1, nextTickAt: 0, units, owner, nations: [], nextNationId: 1 },
    orders: {}, ready: {}, standing: {}, reports: [], messages: [], nextMessageId: 1, coalitions: [], nextCoalitionId: 1, reads: {},
    settings: { tickHourUtc: 20, tickMinuteUtc: 0, tickEveryMinutes: 0, openTick: false, ...settings },
  };
  db.world.nextTickAt = nextTick(db.settings, now);
  return db;
}

export function nextTick(s: Db['settings'], now: number): number {
  if (s.manual) return now + 3650 * 86400000;
  if (s.tickEveryMinutes > 0) { const p = s.tickEveryMinutes * 60000; if (s.rolling) return now + p; return Math.floor(now / p) * p + p; }
  const d = new Date(now);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), s.tickHourUtc, s.tickMinuteUtc);
  return t > now ? t : t + 86400000;
}

export class Game {
  /** root: the public world, which holds the accounts. Given only when this game is a private world. */
  constructor(public db: Db, public map: GameMap, public deps: Deps, private root?: Db) {}

  // ---------------- helpers ----------------
  private get w() { return this.db.world; }
  nation(id: number) { return this.w.nations.find((n) => n.id === id); }
  private userBy(c?: Caller) {
    const id = typeof c === 'object' ? c.uid : c ? this.db.sessions[c] : undefined;
    return id ? this.db.users.find((u) => u.id === id) : undefined;
  }
  hasUser(id: string) { return this.db.users.some((u) => u.id === id); }
  private requireUser(token?: Caller) { return this.userBy(token) ?? fail('Please log in first.'); }
  private requireNation(token?: Caller) {
    const u = this.requireUser(token);
    const n = u.nationId ? this.nation(u.nationId) : undefined;
    if (!n || n.status !== 'active') fail('You need a nation first.');
    return n!;
  }
  isProtected(n: Nation | undefined) { return !!n && !n.bot && this.w.day < n.protectedUntil; }
  shielded = (a: number, b: number) => {
    if (a <= 0 || b <= 0 || a === b) return false;
    return this.isProtected(this.nation(a)) || this.isProtected(this.nation(b));
  };
  ctx(): Ctx { return { map: this.map, units: this.w.units, owner: this.w.owner, shielded: this.shielded, rules: this.rules() }; }
  get setup() { return setupOf(this.db); }
  get era() { return eraById(this.setup.era); }
  /** The era's unit abilities for the board as it stands now. */
  rules() { return rulesFor(this.setup, this.map, this.w); }
  /** What a unit is called in this world's era. */
  unitName(u: { type: UnitType; kind?: string }) { return specOf(this.era, u).name; }
  /** The map of a private world. */
  private roomMap(db: Db) { return mapFor(setupOf(db), this.map); }
  holdingsOf(id: number) { return this.map.regions.filter((r) => r.holding && this.w.owner[r.id] === id).length; }
  private get musterEvery() { return this.setup.quick ? QUICK_MUSTER : MUSTER_EVERY; }
  isMusterDay(day = this.w.day) { return day % this.musterEvery === 0; }
  private daysToMuster() { return (this.musterEvery - (this.w.day % this.musterEvery)) % this.musterEvery; }
  private seats() { return QUICK_SEATS[this.setup.size as QuickSize]; }
  private playerNations() { return this.w.nations.filter((n) => !n.bot && n.status === 'active'); }

  // ---------------- accounts ----------------
  async signup(_t: Caller, a: { username: string; email: string; password: string }) {
    const username = String(a.username || '').trim();
    const email = String(a.email || '').trim().toLowerCase();
    if (!USERNAME_RULE.test(username)) fail('Usernames are 2 to 24 letters, numbers, spaces, dots or dashes.');
    if (!/^\S+@\S+\.\S+$/.test(email)) fail('That email address does not look right.');
    if (String(a.password || '').length < 8) fail('Passwords need at least 8 characters.');
    if (this.db.users.some((u) => u.email === email)) fail('An account with that email already exists.');
    if (this.db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) fail('That username is taken.');
    const user: User = { id: this.deps.token().slice(0, 16), username, email, hash: await this.deps.hash(a.password), isAdmin: this.startsAsAdmin(email), createdAt: this.deps.now(), nationId: null };
    this.db.users.push(user);
    const token = this.deps.token();
    this.db.sessions[token] = user.id;
    this.deps.save();
    return { token, me: this.me(token) };
  }
  async login(_t: Caller, a: { login: string; password: string }) {
    const l = String(a.login || '').trim().toLowerCase();
    const user = this.db.users.find((u) => u.email === l || u.username.toLowerCase() === l);
    if (!user || !(await this.deps.verify(String(a.password || ''), user.hash))) fail('That email or password is not right.');
    const token = this.deps.token();
    this.db.sessions[token] = user!.id;
    this.deps.save();
    return { token, me: this.me(token) };
  }
  logout(t?: Caller) { if (typeof t === 'string') delete this.db.sessions[t]; this.deps.save(); return { ok: true }; }
  private checkUsername(raw: unknown) {
    const username = String(raw || '').trim();
    if (!USERNAME_RULE.test(username)) fail('Usernames are 2 to 24 letters, numbers, spaces, dots or dashes.');
    if (this.db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) fail('That username is taken.');
    return username;
  }
  /** Creates the game profile for an account managed elsewhere (Supabase Auth). The id is the
   *  external user id; there is no local password. Throws GameError if the name is bad or taken. */
  addExternalUser(id: string, email: string, username: string) {
    if (this.hasUser(id)) return this.me({ uid: id });
    const name = this.checkUsername(username);
    const mail = String(email || '').toLowerCase();
    this.db.users.push({ id, username: name, email: mail, hash: '', isAdmin: this.startsAsAdmin(mail), createdAt: this.deps.now(), nationId: null });
    this.deps.save();
    return this.me({ uid: id });
  }
  private startsAsAdmin(email: string) {
    const list = (this.db.settings.adminEmails ?? []).map((e) => e.toLowerCase());
    return list.length ? list.includes(email) : this.db.users.length === 0;
  }
  /** Keeps the stored email in step with the auth provider. */
  syncEmail(id: string, email: string) {
    const u = this.db.users.find((x) => x.id === id);
    if (u && email && u.email !== email.toLowerCase()) { u.email = email.toLowerCase(); this.deps.save(); }
  }
  me(t?: Caller) {
    const u = this.userBy(t);
    if (!u) return null;
    const n = u.nationId ? this.nation(u.nationId) : undefined;
    return { id: u.id, username: u.username, email: u.email, isAdmin: u.isAdmin, moderates: this.moderates(u), suspended: !!this.db.banned?.[u.id], nationId: n && n.status === 'active' ? n.id : null, pastNation: n && n.status !== 'active' ? n.id : null };
  }

  // ---------------- public world ----------------
  world() {
    const last = this.db.reports[this.db.reports.length - 1];
    const nations = this.w.nations.map((n) => this.publicNation(n));
    return {
      day: this.w.day, nextTickAt: this.w.nextTickAt, now: this.deps.now(), muster: this.isMusterDay(),
      daysToMuster: this.daysToMuster(),
      outcome: this.w.outcome,
      lobby: this.db.lobby ? {
        seats: this.seats(), hostId: this.db.users[0]?.id,
        players: this.db.users.map((u) => ({ id: u.id, username: u.username, nationId: u.nationId })),
      } : undefined,
      changes: last?.changes ?? [],
      name: this.db.worldName ?? "Terra",
      setup: this.setup,
      weather: this.db.weather && this.db.weather.day - this.w.day <= 2 ? this.db.weather : undefined, units: this.w.units, owner: this.w.owner, nations,
      coalitions: this.db.coalitions.map((c) => ({ id: c.id, name: c.name, color: c.color, members: c.members })),
      stats: {
        nations: nations.filter((n) => n.status === 'active').length,
        players: nations.filter((n) => n.status === 'active' && !n.bot).length,
        sealed: nations.filter((n) => n.sealed).length,
        battlesYesterday: last ? last.dislodged.length + last.results.filter((r) => r.order.kind === 'move' && !r.success).length : 0,
        freeCities: this.map.regions.filter((r) => r.holding && this.w.owner[r.id] === 0).length,
      },
      headlines: last ? last.headlines.slice(0, 6) : [],
      lastDay: last ? last.day : 0,
      settings: { ...this.db.settings, adminEmails: undefined }, // never publish admin emails
    };
  }
  publicNation(n: Nation) {
    return {
      id: n.id, name: n.name, motto: n.motto, color: n.color, flag: n.flag, culture: n.culture, bot: n.bot, status: n.status,
      capital: this.capital(n),
      foundedDay: n.foundedDay, protectedUntil: n.protectedUntil, home: n.home,
      holdings: this.holdingsOf(n.id), units: this.w.units.filter((u) => u.nation === n.id).length,
      ownerName: n.owner ? this.db.users.find((u) => u.id === n.owner)?.username ?? null : null,
      coalition: this.db.coalitions.find((c) => c.members.includes(n.id))?.id ?? null,
      /** Has this player sealed today's orders? Shows the status only, never the orders. */
      sealed: !n.bot && n.status === 'active' && !!this.db.ready[n.id],
    };
  }
  private capital(n: Nation) {
    const city = n.capital === undefined ? n.home[0] : n.capital;
    return city != null && this.w.owner[city] === n.id && n.status === 'active' ? city : null;
  }
  relocate(t: Caller, a: { region: number }) {
    const n = this.requireNation(t);
    if (this.capital(n) !== null) fail('Your capital is still standing.');
    if (!Number.isInteger(a.region) || !this.map.regions[a.region]?.holding || this.w.owner[a.region] !== n.id) fail('Choose a holding you own.');
    n.capital = a.region;
    this.post('world', 0, n.name + ' establishes its capital in ' + this.map.regions[a.region].name + '.');
    this.deps.save();
    return a.region;
  }
  setPin(t: Caller, a: { region: number; pin: Pin | null }) {
    const n = this.requireNation(t);
    if (!Number.isInteger(a.region) || !this.map.regions[a.region] || (a.pin !== null && !pins.includes(a.pin))) fail('Invalid marker.');
    const markers = n.pins ??= {};
    if (a.pin === null) delete markers[a.region];
    else markers[a.region] = a.pin;
    this.deps.save();
    return markers;
  }
  private records(n: Nation): Records {
    if (n.records) return n.records;
    const since = Math.max(n.foundedDay, this.db.reports[0]?.day ?? this.w.day);
    const stats: Records = { since, peakLand: Math.max(3, this.w.owner.filter(o => o === n.id).length), army: 3, taken: 0, lost: 0, attacks: 0 };
    for (const report of this.db.reports) if (report.day >= since) recordDay(stats, n.id, report);
    return stats;
  }
  nationPage(_t: Caller, a: { id: number }) {
    const n = this.nation(Number(a.id)) ?? fail('No such nation.');
    const history = this.db.reports.map((r) => ({ day: r.day, holdings: r.holdings[n!.id] ?? 0 }));
    const events = this.db.reports.flatMap((r) => r.captures.filter((c) => c.from === n!.id || c.to === n!.id).map((c) => ({ day: r.day, ...c }))).slice(-30);
    return { records: this.records(n!), former: n!.former ?? [], nation: this.publicNation(n!), history, events, regions: this.w.owner.map((o, i) => (o === n!.id ? i : -1)).filter((i) => i >= 0) };
  }
  reports(_t: Caller, a: { from?: number }) {
    const from = Number(a?.from ?? 0);
    return this.db.reports.filter((r) => r.day >= from).slice(-30);
  }
  chronicle() {
    return this.db.reports.slice().reverse().slice(0, 60).map((r) => ({ day: r.day, resolvedAt: r.resolvedAt, muster: r.muster, headlines: r.headlines }));
  }

  // ---------------- founding ----------------
  startSpots(_t: Caller, a: { culture: string }) {
    const c = cultureById(a.culture) ?? fail('Unknown culture.');
    const occupied = this.w.units.filter((u) => u.nation > 0).map((u) => u.region);
    const ownedRegions = this.w.owner.map((o, i) => (o > 0 ? i : -1)).filter((i) => i >= 0);
    const danger = bfs(this.map, [...occupied, ...ownedRegions]);
    const free = this.map.regions.filter((r) => r.holding && this.w.owner[r.id] === 0 && !this.w.units.some((u) => u.region === r.id && u.nation > 0));
    const apart = (gap: number, overseas = false) => free
      .filter((r) => danger[r.id] < 0 || danger[r.id] >= gap)
      .map((r) => ({ r, group: this.startGroup(r.id, overseas) }))
      .filter((s) => s.group.length === 3);
    let spots = apart(3);
    // a quick game must have room for everyone it let in, even on a cramped map
    if (this.setup.quick) for (const [gap, overseas] of [[2, false], [1, false], [2, true], [1, true]] as const) {
      if (!spots.length) spots = apart(gap, overseas);
    }
    const own = spots.filter((s) => s.r.culture === c.id);
    const list = (own.length ? own : spots).slice();
    shuffle(mulberry32(this.w.day * 31 + c.id.length), list);
    return list.slice(0, 6).map((s) => ({ region: s.r.id, name: s.r.name, holdings: s.group, frontier: s.r.culture !== c.id }));
  }
  /** A start and its two nearest free cities: close by over land, or anywhere when overseas. */
  private startGroup(start: number, overseas = false): number[] {
    const d = bfs(this.map, [start], (r) => overseas || this.map.regions[r].type === 'land');
    const near = this.map.regions
      .filter((r) => r.holding && r.id !== start && d[r.id] > 0 && (overseas || d[r.id] <= 3) && this.w.owner[r.id] === 0 && !this.w.units.some((u) => u.region === r.id && u.nation > 0))
      .sort((a, b) => d[a.id] - d[b.id]);
    return near.length >= 2 ? [start, near[0].id, near[1].id] : [start];
  }
  found(t: Caller, a: { culture: string; region: number; name: string; motto?: string; color: string; flag: Flag }) {
    const user = this.requireUser(t);
    if (this.setup.quick && !this.db.lobby) fail('This game has already started.');
    if (user.nationId && this.nation(user.nationId)?.status === 'active') fail('You already lead a nation.');
    const nation = this.createNation(a, user.id, false);
    user.nationId = nation.id;
    this.deps.save();
    return { nation: this.publicNation(nation) };
  }
  setFlag(t: Caller, a: { flag: Flag }) {
    const n = this.requireNation(t);
    if (!a.flag || typeof a.flag !== 'object') fail('Choose a flag first.');
    n.flag = sanitizeFlag(a.flag, n.color);
    this.deps.save();
    return n.flag;
  }
  createNation(a: { culture: string; region: number; name: string; motto?: string; color: string; flag: Flag }, owner: string | null, bot: boolean): Nation {
    const culture = cultureById(a.culture) ?? fail('Unknown culture.');
    const name = String(a.name || '').trim();
    if (name.length < 3 || name.length > 32) fail('Nation names are 3 to 32 characters.');
    if (this.w.nations.some((n) => n.status === 'active' && n.name.toLowerCase() === name.toLowerCase())) fail('A nation with that name already exists.');
    const spot = this.map.regions[Number(a.region)];
    if (!spot || !spot.holding || this.w.owner[spot.id] !== 0) fail('That starting spot is no longer free.');
    let group = this.startGroup(spot.id);
    if (group.length < 3 && this.setup.quick) group = this.startGroup(spot.id, true);
    if (group.length < 3) fail('That starting spot is no longer free.');
    const color = /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : culture.pigment;
    const n: Nation = {
      id: this.w.nextNationId++, name, motto: String(a.motto || '').slice(0, 60), color, flag: sanitizeFlag(a.flag, color), culture: culture.id,
      capital: group[0], owner, bot, foundedDay: this.w.day, status: 'active', protectedUntil: this.w.day + (this.setup.quick ? 0 : PROTECTION_DAYS), lastOrdersDay: this.w.day, home: group,
    };
    this.w.nations.push(n);
    this.w.units = this.w.units.filter((u) => !group.includes(u.region));
    // two legions and, if the nation has a coast, one fleet
    const coastal = group.slice(1).find((g) => this.map.regions[g].coastal) ?? group.find((g) => this.map.regions[g].coastal);
    for (const g of group) {
      this.w.owner[g] = n.id;
      this.w.units.push({ region: g, nation: n.id, type: g === coastal ? 'fleet' : 'legion' });
    }
    this.db.standing[n.id] = { retreats: {}, builds: [] };
    this.post('world', 0, `${n.name} is founded in ${spot.name}.`);
    return n;
  }

  // ---------------- quick game lobby ----------------
  startGame(t: Caller) {
    const u = this.requireUser(t);
    if (!this.db.lobby) fail('This game has already started.');
    if (this.db.users[0].id !== u.id) fail('Only the host can start the game.');
    const missing = this.setup.quick!.players - this.playerNations().length;
    if (missing > 0) fail(`Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'} to choose a nation.`);
    // someone who deleted their account in the lobby left their nation to the computer: free it
    for (const n of this.w.nations.filter((x) => x.bot)) this.withdraw(n);
    // computer nations take what is left once everyone has picked a start
    const { bots, size, seed } = this.setup;
    if (bots !== 'none') this.seedBots(botCount(bots, size), seed);
    delete this.db.lobby;
    this.w.nextTickAt = nextTick(this.db.settings, this.deps.now());
    this.post('world', 0, `The game begins. Each turn lasts ${duration(this.setup.quick!.minutes)}, or less when everyone seals.`);
    this.deps.save();
    return { ok: true };
  }
  leaveLobby(t: Caller) {
    const u = this.requireUser(t);
    if (!this.db.lobby) fail('This game has already started.');
    if (this.db.users[0].id === u.id) fail('You are the host. Delete the game to close it.');
    const n = u.nationId ? this.nation(u.nationId) : undefined;
    if (n) this.withdraw(n);
    this.db.users = this.db.users.filter((x) => x !== u);
    this.deps.save();
    return { ok: true };
  }
  /** Takes a nation off the board before the game starts and frees its cities. */
  private withdraw(n: Nation) {
    this.releaseNation(n, true);
    this.w.nations = this.w.nations.filter((x) => x !== n);
    delete this.db.standing[n.id];
    this.post('world', 0, `${n.name} withdraws before the game begins.`);
  }

  // ---------------- orders ----------------
  myState(t?: Caller) {
    const u = this.userBy(t);
    if (!u) return null;
    const n = u.nationId ? this.nation(u.nationId) : undefined;
    if (!n || n.status !== 'active') return { nation: null, pastNation: n ? this.publicNation(n) : null };
    const myUnits = this.w.units.filter((x) => x.nation === n.id);
    const holdings = this.holdingsOf(n.id);
    return {
      nation: this.publicNation(n), orders: this.db.orders[n.id] ?? [], ready: !!this.db.ready[n.id],
      standing: this.db.standing[n.id] ?? { retreats: {}, builds: [] }, protected: this.isProtected(n),
      musterBalance: holdings - myUnits.length,
      pins: n.pins ?? {},
      repeat: this.repeatable(n),
      unread: this.unread(u.id, n.id),
      muted: this.w.nations.filter((x) => this.hides(u.id, x.id)).map((x) => x.id),
      openReports: this.moderates(u) ? this.openReports(u.id).length : 0,
    };
  }
  private repeatable(n: Nation): Order[] {
    const report = this.db.reports.at(-1);
    if (!report || report.day !== this.w.day - 1) return [];
    const ctx = this.ctx();
    return report.results.filter(r => r.nation === n.id &&
      !(r.order.kind === 'move' && r.success) && !report.dislodged.some(d => d.unit.region === r.order.unit) &&
      !checkOrder(ctx, n.id, r.order)).map(r => r.order);
  }
  setOrders(t: Caller, a: { orders: Order[]; day?: number }) {
    if (a.day !== undefined && a.day !== this.w.day) fail(`The ${turnWord(this.setup).toLowerCase()} has changed. Review your new orders.`);
    const n = this.requireNation(t);
    const ctx = this.ctx();
    const clean: Order[] = [];
    const errors: { unit: number; error: string }[] = [];
    const seen = new Set<number>();
    for (const raw of a.orders || []) {
      const o = normalizeOrder(raw);
      if (!o || seen.has(o.unit)) continue;
      const err = checkOrder(ctx, n.id, o);
      if (err) errors.push({ unit: o.unit, error: err });
      else { clean.push(o); seen.add(o.unit); }
    }
    this.db.orders[n.id] = clean;
    n.lastOrdersDay = this.w.day;
    this.deps.save();
    return { orders: clean, errors };
  }
  setReady(t: Caller, a: { ready: boolean; orders?: Order[]; day?: number }) {
    const n = this.requireNation(t);
    if (a.day !== undefined && a.day !== this.w.day) fail(`The ${turnWord(this.setup).toLowerCase()} has changed. Review your new orders.`);
    if (a.ready && a.orders) {
      const { errors } = this.setOrders(t, { orders: a.orders });
      if (errors.length) fail(errors[0].error);
    }
    this.db.ready[n.id] = !!a.ready;
    n.lastOrdersDay = this.w.day;
    if (this.db.ready[n.id] && this.allSealed()) {
      const day = this.w.day;
      this.tick();
      return { ready: false, resolved: day };
    }
    this.deps.save();
    return { ready: this.db.ready[n.id], resolved: null as number | null };
  }
  /** True when auto-resolve is on and every active player-run nation has sealed its orders. */
  allSealed() {
    if (this.db.settings.autoResolve === false) return false;
    const players = this.w.nations.filter((n) => !n.bot && n.status === 'active' && n.owner);
    return players.length > 0 && players.every((n) => this.db.ready[n.id]);
  }
  setStanding(t: Caller, a: Standing) {
    const n = this.requireNation(t);
    const retreats: Record<number, number> = {};
    for (const [k, v] of Object.entries(a.retreats || {})) retreats[Number(k)] = Number(v);
    const allowed = roster(this.era, this.setup.complexity);
    const builds = (a.builds || []).flatMap((b) => {
      const region = Number(b.region);
      if (!n.home.includes(region)) return [];
      const spec = b.kind ? allowed.find((u) => u.id === b.kind) : allowed.find((u) => u.tier === 'basic' && u.base === b.type);
      if (!spec || (spec.base === 'fleet' && !this.map.regions[region]?.coastal)) return [];
      return [{ region, type: spec.base, ...(spec.tier === 'basic' ? {} : { kind: spec.id }) }];
    });
    this.db.standing[n.id] = { retreats, builds };
    this.deps.save();
    return this.db.standing[n.id];
  }

  // ---------------- the tick ----------------
  maybeTick() {
    let changed = false;
    if (!this.root && sweep(this.db, this.deps.now())) { this.deps.save(); changed = true; }
    for (const room of this.db.rooms ?? []) {
      // only build a room's game (and its map) when its day is due
      if (!room.db.world.outcome && this.deps.now() >= room.db.world.nextTickAt && new Game(room.db, this.roomMap(room.db), this.deps, this.db).maybeTick()) changed = true;
    }
    if (!this.w.outcome && this.deps.now() >= this.w.nextTickAt) { this.tick(); return true; }
    return changed;
  }
  resolveNow(t: Caller) {
    const u = this.requireUser(t);
    if (!u.isAdmin && !this.db.settings.openTick) fail('Only the world admin can resolve early.');
    return { report: this.tick() };
  }
  setTickSchedule(t: Caller, a: { hour?: number; minute?: number; everyMinutes?: number }) {
    const u = this.requireUser(t);
    if (!u.isAdmin) fail('Only the world admin can change the schedule.');
    const s = this.db.settings;
    if (a.hour !== undefined) s.tickHourUtc = Math.max(0, Math.min(23, Number(a.hour)));
    if (a.minute !== undefined) s.tickMinuteUtc = Math.max(0, Math.min(59, Number(a.minute)));
    if (a.everyMinutes !== undefined) s.tickEveryMinutes = Math.max(0, Number(a.everyMinutes));
    this.w.nextTickAt = nextTick(s, this.deps.now());
    this.deps.save();
    return { settings: s, nextTickAt: this.w.nextTickAt };
  }

  tick(): DayReport {
    const w = this.w, map = this.map, day = w.day;
    if (w.outcome) fail('This world has finished.');
    if (this.db.lobby) fail('The game has not started yet.');
    const previous = [...w.owner];
    const playing = w.nations.filter(n => n.status === 'active');
    for (const n of playing) {
      n.records ??= this.records(n);
      if (n.capital === undefined) n.capital = this.capital(n);
    }
    const muster = this.isMusterDay(day);
    const before = w.units.map((u) => ({ ...u }));
    const nationName = (id: number) => (id === 0 ? 'free city' : this.nation(id)?.name ?? '?');

    // 1. bots write orders
    for (const n of w.nations) if (n.bot && n.status === 'active') { this.db.orders[n.id] = botOrders(this, n); n.lastOrdersDay = day; }
    // 2. gather + re-validate everything
    const ctx = this.ctx();
    const all: Order[] = [];
    for (const n of w.nations) {
      if (n.status !== 'active') continue;
      for (const o of this.db.orders[n.id] ?? []) if (!checkOrder(ctx, n.id, o)) all.push(o);
    }
    const event = this.db.weather;
    const impact = event?.day === day ? { ...event, destroyed: [], ruined: [] } : undefined;
    if (impact) {
      for (const [i, o] of all.entries()) {
        if (impact.regions.includes(o.unit)) all[i] = { kind: 'hold', unit: o.unit };
      }
    }
    if (!event || day >= event.day) {
      const gap = hazardGap(this.setup.hazards);
      this.db.weather = gap ? forecast(map, day, Math.random, gap) : undefined;
    }
    const adj = adjudicate(map, w.units, all, ctx.rules);
    const held = tracksHeld(this.setup);

    // 3. apply moves
    const dislodgedSet = new Set(adj.dislodged.map((d) => d.unit.region));
    const movedFrom = new Map(adj.moved.map((m) => [m.from, m.to]));
    const next: Unit[] = [];
    for (const u of w.units) {
      if (dislodgedSet.has(u.region)) continue;
      const to = movedFrom.get(u.region);
      const v = { ...u, region: to ?? u.region };
      if (held) v.held = to === undefined ? (u.held ?? 0) + 1 : 0;
      next.push(v);
    }
    // 4. retreats (standing preference, else toward home), same tick
    const occupied = new Set(next.map((u) => u.region));
    const wants = new Map<number, { d: (typeof adj.dislodged)[number]; to: number | null }[]>();
    const retreatOut: DayReport['dislodged'] = [];
    for (const d of adj.dislodged) {
      if (d.unit.nation === 0) { retreatOut.push({ unit: d.unit, to: null }); continue; }
      const options = map.regions[d.unit.region].adj.filter((r) => adjacentFor(map, d.unit.region, r, d.unit.type) && (!ctx.rules?.canEnter || ctx.rules.canEnter(d.unit, r)) && !occupied.has(r) && !adj.contested.has(r) && r !== d.from);
      const pref = this.db.standing[d.unit.nation]?.retreats?.[d.unit.region];
      let to: number | null = null;
      if (pref !== undefined && pref >= 0 && options.includes(pref)) to = pref;
      else if (pref === -1) to = null;
      else if (options.length) {
        const n = this.nation(d.unit.nation)!;
        const dist = bfs(map, n.home);
        to = options.slice().sort((a, b) => (dist[a] < 0 ? 999 : dist[a]) - (dist[b] < 0 ? 999 : dist[b]) || a - b)[0];
      }
      if (to === null) { retreatOut.push({ unit: d.unit, to: null }); continue; }
      if (!wants.has(to)) wants.set(to, []);
      wants.get(to)!.push({ d, to });
    }
    for (const [to, list] of wants) {
      if (list.length === 1) { next.push({ ...list[0].d.unit, region: to, ...(held ? { held: 0 } : {}) }); retreatOut.push({ unit: list[0].d.unit, to }); }
      else list.forEach((x) => retreatOut.push({ unit: x.d.unit, to: null }));
    }
    w.units = next;

    // 5. ownership
    const captures: Capture[] = [];
    for (const u of w.units) {
      if (u.nation === 0 || map.regions[u.region].type !== 'land') continue;
      const prev = w.owner[u.region];
      if (prev !== u.nation) {
        if (map.regions[u.region].holding) captures.push({ region: u.region, from: prev, to: u.nation });
        w.owner[u.region] = u.nation;
      }
    }

    const announcements: string[] = [];
    for (const n of playing) {
      const city = n.capital;
      if (city == null || w.owner[city] === n.id) continue;
      (n.former ??= []).push(city);
      n.capital = n.bot ? map.regions.find(r => r.holding && w.owner[r.id] === n.id)?.id ?? null : null;
      if (!w.owner[city]) continue;
      const news = nationName(w.owner[city]) + ' captured ' + map.regions[city].name + ', the capital of ' + n.name + '.';
      announcements.push(news);
      this.post('world', 0, news);
    }
    // 6. falls, dormancy
    const headlines: string[] = [];
    for (const n of w.nations) {
      if (n.status !== 'active') continue;
      if (this.holdingsOf(n.id) === 0) {
        n.status = 'fallen';
        this.releaseNation(n, false);
        headlines.push(`${n.name} has fallen. Its last holding is gone.`);
      } else if (!n.bot && day - n.lastOrdersDay >= DORMANT_AFTER) {
        n.status = 'dormant';
        this.releaseNation(n, true);
        headlines.push(`${n.name} falls silent. Its cities declare themselves free.`);
      }
    }

    // 7. muster
    const built: Unit[] = [], disbanded: Unit[] = [];
    if (muster) {
      for (const n of w.nations) {
        if (n.status !== 'active') continue;
        const mine = w.units.filter((u) => u.nation === n.id);
        let bal = this.holdingsOf(n.id) - mine.length;
        if (bal > 0) {
          const queue = [...(this.db.standing[n.id]?.builds ?? [])];
          const free = n.home.filter((h) => w.owner[h] === n.id && !w.units.some((u) => u.region === h));
          const plan: Unit[] = [];
          for (const b of queue) {
            const spec = b.kind ? this.era.units.find((x) => x.id === b.kind) : undefined;
            if (spec?.unlockDay && day < spec.unlockDay) continue;
            if (bal > plan.length && free.includes(b.region) && !plan.some((p) => p.region === b.region)) plan.push({ region: b.region, nation: n.id, type: b.type, ...(b.kind ? { kind: b.kind } : {}) });
          }
          for (const h of free) if (bal > plan.length && !plan.some((p) => p.region === h)) {
            const hasFleet = mine.some((u) => u.type === 'fleet');
            plan.push({ region: h, nation: n.id, type: map.regions[h].coastal && !hasFleet ? 'fleet' : 'legion' });
          }
          w.units.push(...plan); built.push(...plan); bal -= plan.length;
        } else if (bal < 0) {
          const dist = bfs(map, n.home);
          const order = mine.slice().sort((a, b) => (dist[b.region] < 0 ? 999 : dist[b.region]) - (dist[a.region] < 0 ? 999 : dist[a.region]));
          const gone = order.slice(0, -bal);
          w.units = w.units.filter((u) => !gone.includes(u));
          disbanded.push(...gone);
        }
      }
    }

    // 8. headlines
    const label = (r: OrderResult) => (r.nation === 0 ? 'garrison' : this.unitName(r).toLowerCase());
    const results = adj.results.map((r) => ({ ...r, text: describeOrder(map, r.order, label(r)), why: r.nation > 0 ? explainFailure(map, r, all, before) : undefined }));
    const byTaker = new Map<number, Capture[]>();
    for (const c of captures) { if (!byTaker.has(c.to)) byTaker.set(c.to, []); byTaker.get(c.to)!.push(c); }
    const takes: string[] = [];
    for (const [to, list] of byTaker) {
      const n = this.nation(to)!;
      const fromPlayer = list.filter((c) => c.from > 0);
      if (fromPlayer.length) takes.push(`${n.name} seizes ${listNames(fromPlayer.map((c) => map.regions[c.region].name))} from ${nationName(fromPlayer[0].from)}.`);
      const freed = list.filter((c) => c.from === 0);
      if (freed.length) takes.push(freed.length === 1 ? `The free city of ${map.regions[freed[0].region].name} opens its gates to ${n.name}.` : `${n.name} takes ${freed.length} free cities, among them ${map.regions[freed[0].region].name}.`);
    }
    const battles = adj.dislodged.filter((d) => d.unit.nation > 0);
    const bounces = adj.results.filter((r) => r.order.kind === 'move' && !r.success && r.nation > 0).length;
    const lines = [...takes, ...headlines];
    if (event && event.day - day <= 3) {
      const places = event.regions.map(id => map.regions[id].name).join(', ');
      lines.unshift(impact ? `${event.kind} in ${places}. Units there held position.` :
        `${event.kind} forecast for day ${event.day}. Units starting in ${places} will hold.`);
    }
    if (battles.length) lines.push(`${battles.length} ${battles.length === 1 ? 'army was' : 'armies were'} driven from the field; ${retreatOut.filter((r) => r.to === null && r.unit.nation > 0).length} did not survive the retreat.`);
    if (bounces) lines.push(`${bounces} ${bounces === 1 ? 'attack' : 'attacks'} broke against equal force.`);
    if (muster) lines.push(`${this.setup.quick ? 'Muster' : 'Muster Day'}: ${built.length} new units raised, ${disbanded.length} disbanded.`);
    if (!lines.length) lines.push('A quiet day. The borders hold.');

    const holdings: Record<number, number> = {};
    for (const n of w.nations) if (n.status === 'active') holdings[n.id] = this.holdingsOf(n.id);
    const changes: Capture[] = [];
    w.owner.forEach((to, region) => {
      if (to !== previous[region]) changes.push({ region, from: previous[region], to });
    });
    lines.unshift(...announcements);
    w.outcome = finish(this.setup, day, map.regions.filter(r => r.holding).length, holdings, w.nations, this.db.coalitions);
    if (w.outcome) lines.unshift(w.outcome.headline);
    const report: DayReport = {
      changes,
      day, resolvedAt: this.deps.now(), muster, before, after: w.units.map((u) => ({ ...u })),
      results, dislodged: retreatOut, captures, built, disbanded, headlines: lines, holdings,
      ...(impact ? { impact } : {}),
    };
    for (const n of playing) {
      const stats = n.records!;
      stats.peakLand = Math.max(stats.peakLand, w.owner.filter(o => o === n.id).length);
      if (n.status !== 'active') stats.ended = day;
      recordDay(stats, n.id, report);
    }
    this.db.reports.push(report);
    if (this.db.reports.length > 120) this.db.reports.splice(0, this.db.reports.length - 120);
    w.day = day + 1;
    this.db.orders = {}; this.db.ready = {};
    w.nextTickAt = w.outcome ? Number.MAX_SAFE_INTEGER : nextTick(this.db.settings, this.deps.now() + (this.db.settings.rolling ? 0 : 1000));
    this.post('world', 0, `${turnWord(this.setup)} ${day} resolved. ${lines[0]}`);
    this.deps.save();
    return report;
  }
  private releaseNation(n: Nation, garrison: boolean) {
    const w = this.w;
    w.units = w.units.filter((u) => u.nation !== n.id);
    w.owner.forEach((o, i) => {
      if (o !== n.id) return;
      w.owner[i] = 0;
      if (garrison && this.map.regions[i].holding && !w.units.some((u) => u.region === i)) w.units.push({ region: i, nation: 0, type: 'legion' });
    });
    for (const c of this.db.coalitions) c.members = c.members.filter((m) => m !== n.id);
  }

  // ---------------- chat ----------------
  private post(channel: string, from: number, body: string) {
    this.db.messages.push({ id: this.db.nextMessageId++, channel, from, body, at: this.deps.now() });
    if (this.db.messages.length > 5000) this.db.messages.splice(0, 1000);
  }
  private canRead(nation: Nation, channel: string) {
    if (channel === 'world' || channel.startsWith('region:')) return true;
    if (channel.startsWith('dm:')) return channel.slice(3).split('-').map(Number).includes(nation.id);
    if (channel.startsWith('co:')) return !!this.db.coalitions.find((c) => c.id === Number(channel.slice(3)))?.members.includes(nation.id);
    return false;
  }
  channels(t: Caller) {
    const u = this.requireUser(t);
    const n = this.requireNation(t);
    const conts = new Set(this.w.owner.map((o, i) => (o === n.id ? this.map.regions[i].continent : null)).filter(Boolean) as string[]);
    const dms = new Set(this.db.messages.filter((m) => m.channel.startsWith('dm:') && this.canRead(n, m.channel) && !this.hides(u.id, m.from)).map((m) => m.channel));
    const list: { id: string; label: string; kind: string; unread: number }[] = [{ id: 'world', label: this.db.worldName ?? 'Terra', kind: 'world', unread: 0 }];
    for (const c of conts) list.push({ id: `region:${channelKeys[c] ?? c}`, label: cap(c), kind: 'region', unread: 0 });
    const co = this.db.coalitions.find((c) => c.members.includes(n.id));
    if (co) list.push({ id: `co:${co.id}`, label: co.name, kind: 'coalition', unread: 0 });
    for (const d of dms) {
      const other = d.slice(3).split('-').map(Number).find((x) => x !== n.id) ?? n.id;
      list.push({ id: d, label: this.nation(other)?.name ?? '?', kind: 'dm', unread: 0 });
    }
    const reads = this.db.reads[u.id] ?? {};
    for (const c of list) c.unread = this.db.messages.filter((m) => m.channel === c.id && m.id > (reads[c.id] ?? 0) && m.from !== n.id && !this.hides(u.id, m.from)).length;
    return list;
  }
  private unread(userId: string, nationId: number) {
    const n = this.nation(nationId)!;
    const reads = this.db.reads[userId] ?? {};
    return this.db.messages.filter((m) => m.from !== nationId && m.channel !== 'world' && !m.channel.startsWith('region:') && this.canRead(n, m.channel) && m.id > (reads[m.channel] ?? 0) && !this.hides(userId, m.from)).length;
  }
  messages(t: Caller, a: { channel: string; after?: number }) {
    const u = this.requireUser(t);
    const n = this.requireNation(t);
    if (!this.canRead(n, a.channel)) fail('You cannot read that channel.');
    const list = this.db.messages.filter((m) => m.channel === a.channel && m.id > Number(a.after ?? 0) && !this.hides(u.id, m.from)).slice(-100);
    if (list.length) { this.db.reads[u.id] = { ...(this.db.reads[u.id] ?? {}), [a.channel]: list[list.length - 1].id }; }
    return list;
  }
  send(t: Caller, a: { channel?: string; to?: number; body: string }) {
    const n = this.requireNation(t);
    this.requireVoice(n);
    const body = String(a.body || '').trim().slice(0, 800);
    if (!body) fail('Write something first.');
    let channel = a.channel ?? '';
    if (a.to !== undefined) {
      const other = this.nation(Number(a.to));
      if (!other || other.id === n.id) fail('No such nation.');
      channel = `dm:${Math.min(n.id, other!.id)}-${Math.max(n.id, other!.id)}`;
    }
    if (channel.startsWith('dm:') && channel.slice(3).split('-').some((id) => this.hides(n.owner!, Number(id)))) fail('You muted this player. Unmute them to write.');
    if (!this.canRead(n, channel)) fail('You cannot write there.');
    this.post(channel, n.id, body);
    this.deps.save();
    return { channel };
  }

  // ---------------- player safety ----------------
  /** Did this player mute the person who leads (or led) that nation? */
  private hides(userId: string, nationId: number) {
    const list = nationId > 0 ? (this.root ?? this.db).mutes?.[userId] : undefined;
    const who = list?.length ? personOf(this.nation(nationId)) : null;
    return !!who && list!.includes(who);
  }
  /** Everything a nation can put in front of others by writing: chat, coalition names, invitations. */
  private requireVoice(n: Nation) {
    const until = this.db.silenced?.[n.owner!] ?? 0;
    if (until > this.deps.now()) fail(`An admin has blocked you from chat until ${new Date(until).toISOString().slice(0, 16).replace('T', ' ')} UTC.`);
    const recent = this.db.messages.filter((m) => m.from === n.id && m.at > this.deps.now() - 60000).length;
    if (recent >= 20) fail('Slow down: at most 20 messages a minute.');
  }
  /** The person leading a nation, for muting and reporting. */
  private personAt(nation: unknown, me: User) {
    const n = this.nation(Number(nation)) ?? fail('No such nation.');
    const who = personOf(n) ?? fail('A computer runs this nation.');
    if (who === me.id) fail('That is you.');
    return { n, who };
  }
  mute(t: Caller, a: { nation: number }) {
    const u = this.requireUser(t);
    const { who } = this.personAt(a.nation, u);
    const mutes = (this.root ?? this.db).mutes ??= {};
    const list = mutes[u.id] ??= [];
    if (list.length >= 500) fail('Your mute list is full.');
    if (!list.includes(who)) list.push(who);
    this.deps.save();
    return { ok: true };
  }
  unmute(t: Caller, a: { nation?: number; user?: string }) {
    const u = this.requireUser(t);
    const who = a.user !== undefined ? String(a.user) : this.personAt(a.nation, u).who;
    const mutes = (this.root ?? this.db).mutes;
    if (mutes?.[u.id]) mutes[u.id] = mutes[u.id].filter((x) => x !== who);
    this.deps.save();
    return { ok: true };
  }
  myMutes(t: Caller) {
    const u = this.requireUser(t);
    const root = this.root ?? this.db;
    return (root.mutes?.[u.id] ?? []).map((id) => ({ id, username: root.users.find((x) => x.id === id)?.username ?? '?' }));
  }
  /** Reports a message, or a nation for its name, motto or flag. The admins of this world see it, unless
   *  it is about one of them in a private world: then it goes to the admins of the public world. */
  report(t: Caller, a: { message?: number; nation?: number; reason: Reason; note?: string }) {
    const u = this.requireUser(t);
    if (!Object.hasOwn(REASONS, String(a.reason))) fail('Choose a reason.');
    const m = a.message === undefined ? undefined : this.db.messages.find((x) => x.id === Number(a.message)) ?? fail('That message is no longer available.');
    if (m && !this.canRead(this.requireNation(t), m.channel)) fail('That message is no longer available.');
    const { n, who } = this.personAt(m ? m.from : a.nation, u);
    const target = this.db.users.find((x) => x.id === who);
    const upstairs = !!this.root && !!target && this.moderates(target);
    const home = upstairs ? this.root! : this.db;
    const list = home.reported = pruneReports(home.reported ?? [], this.deps.now());
    const world = upstairs ? this.db.worldName ?? '' : undefined;
    const mine = list.filter((r) => r.by === u.id);
    if (mine.some((r) => !r.closedAt && r.against === who && r.message?.id === m?.id && r.world === world)) fail('You already reported this. An admin will look at it.');
    if (mine.filter((r) => r.at > this.deps.now() - 86400000).length >= 20) fail('You have sent 20 reports today. Try again tomorrow.');
    list.push({
      id: list.reduce((x, r) => Math.max(x, r.id), 0) + 1, at: this.deps.now(), by: u.id, against: who, reason: a.reason, note: String(a.note ?? '').trim().slice(0, 500),
      nation: { id: n.id, name: n.name, motto: n.motto },
      ...(m ? { message: { id: m.id, channel: m.channel, body: m.body, at: m.at } } : {}),
      ...(world !== undefined ? { world } : {}),
    });
    this.deps.save();
    return { ok: true, upstairs };
  }
  /** Reports waiting for this admin. Nobody handles a report about themselves. */
  private openReports(adminId: string) { return (this.db.reported ?? []).filter((r) => !r.closedAt && r.against !== adminId); }

  // ---------------- coalitions ----------------
  createCoalition(t: Caller, a: { name: string; color?: string }) {
    const n = this.requireNation(t);
    this.requireVoice(n);
    if (this.db.coalitions.some((c) => c.members.includes(n.id))) fail('Leave your coalition first.');
    const name = String(a.name || '').trim();
    if (name.length < 3 || name.length > 32) fail('Coalition names are 3 to 32 characters.');
    const c: Coalition = { id: this.db.nextCoalitionId++, name, color: /^#[0-9a-f]{6}$/i.test(a.color ?? '') ? a.color! : n.color, founder: n.id, members: [n.id], invites: [], foundedDay: this.w.day };
    this.db.coalitions.push(c);
    this.post('world', 0, `${n.name} founds the coalition “${name}”.`);
    this.deps.save();
    return c;
  }
  inviteToCoalition(t: Caller, a: { nation: number }) {
    const n = this.requireNation(t);
    this.requireVoice(n);
    const c = this.db.coalitions.find((x) => x.members.includes(n.id)) ?? fail('You are not in a coalition.');
    const other = this.nation(Number(a.nation));
    if (!other || other.status !== 'active') fail('No such nation.');
    if (!c!.invites.includes(other!.id)) c!.invites.push(other!.id);
    this.post(`dm:${Math.min(n.id, other!.id)}-${Math.max(n.id, other!.id)}`, n.id, `[Invitation] ${n.name} invites you to join the coalition “${c!.name}”. Open the Nations tab to accept.`);
    this.deps.save();
    return c;
  }
  joinCoalition(t: Caller, a: { id: number }) {
    const n = this.requireNation(t);
    const c = this.db.coalitions.find((x) => x.id === Number(a.id)) ?? fail('No such coalition.');
    if (!c!.invites.includes(n.id)) fail('You need an invitation.');
    for (const o of this.db.coalitions) o.members = o.members.filter((m) => m !== n.id);
    c!.invites = c!.invites.filter((i) => i !== n.id);
    c!.members.push(n.id);
    this.post('world', 0, `${n.name} joins the coalition “${c!.name}”.`);
    this.cleanCoalitions();
    this.deps.save();
    return c;
  }
  leaveCoalition(t: Caller) {
    const n = this.requireNation(t);
    const c = this.db.coalitions.find((x) => x.members.includes(n.id));
    if (!c) return { ok: true };
    c.members = c.members.filter((m) => m !== n.id);
    this.post('world', 0, `${n.name} leaves the coalition “${c.name}”.`);
    this.cleanCoalitions();
    this.deps.save();
    return { ok: true };
  }
  myInvites(t: Caller) {
    const n = this.requireNation(t);
    return this.db.coalitions.filter((c) => c.invites.includes(n.id) && !this.hides(n.owner!, c.founder)).map((c) => ({ id: c.id, name: c.name }));
  }
  private cleanCoalitions() { this.db.coalitions = this.db.coalitions.filter((c) => c.members.length > 0); }

  // ---------------- admin testing tools ----------------
  // Admin rights live on the player record (db.users[].isAdmin), checked here on the server for
  // every call. The first player on a world is admin; admins can promote others.
  private requireAdmin(t: Caller) {
    const u = this.requireUser(t);
    if (!u.isAdmin) fail('Only a world admin can do that.');
    return u;
  }
  private adminRegion(r: unknown) {
    const id = Number(r);
    if (!Number.isInteger(id) || !this.map.regions[id]) fail('Pick a region first.');
    return this.map.regions[id];
  }
  adminOverview(t: Caller) {
    this.requireAdmin(t);
    return {
      day: this.w.day, nextTickAt: this.w.nextTickAt, muster: this.isMusterDay(), daysToMuster: this.daysToMuster(),
      settings: { ...this.db.settings },
      players: this.db.users.map((u) => ({ id: u.id, username: u.username, isAdmin: u.isAdmin, nationId: u.nationId, nation: u.nationId ? this.nation(u.nationId)?.name ?? null : null })),
      nations: this.w.nations.filter((n) => n.status === 'active').map((n) => ({ id: n.id, name: n.name, bot: n.bot, protectedUntil: n.protectedUntil })),
    };
  }
  /** Resolves several days back to back (each one is a full daily tick for the whole world). */
  adminAdvance(t: Caller, a: { days?: number }) {
    this.requireAdmin(t);
    const days = Math.max(1, Math.min(30, Math.floor(Number(a.days) || 1)));
    let resolved = 0;
    while (!this.w.outcome && resolved < days) { this.tick(); resolved++; }
    return { day: this.w.day, resolved, headlines: this.db.reports.at(-1)?.headlines ?? [] };
  }
  /** Resolves days until today is Muster Day; with resolve, resolves the muster too. */
  adminToMuster(t: Caller, a: { resolve?: boolean }) {
    this.requireAdmin(t);
    let resolved = 0;
    while (!this.w.outcome && !this.isMusterDay() && resolved < this.musterEvery) { this.tick(); resolved++; }
    if (a.resolve && !this.w.outcome) { this.tick(); resolved++; }
    return { day: this.w.day, resolved };
  }
  adminSetAutoResolve(t: Caller, a: { on: boolean }) {
    this.requireAdmin(t);
    this.db.settings.autoResolve = !!a.on;
    this.deps.save();
    return { settings: { ...this.db.settings } };
  }
  adminSetOpenTick(t: Caller, a: { open: boolean }) {
    this.requireAdmin(t);
    this.db.settings.openTick = !!a.open;
    this.deps.save();
    return { settings: { ...this.db.settings } };
  }
  /** days = 0 ends a nation's newcomer protection now; otherwise protects it for that many more days. */
  adminSetProtection(t: Caller, a: { nation: number; days: number }) {
    this.requireAdmin(t);
    const n = this.nation(Number(a.nation)) ?? fail('No such nation.');
    n!.protectedUntil = this.w.day + Math.max(0, Math.min(60, Math.floor(Number(a.days) || 0)));
    this.deps.save();
    return { nation: n!.id, protectedUntil: n!.protectedUntil };
  }
  adminPlaceUnit(t: Caller, a: { region: number; type: UnitType; nation: number; kind?: string }) {
    this.requireAdmin(t);
    const r = this.adminRegion(a.region);
    const nation = Number(a.nation);
    if (nation !== 0 && this.nation(nation)?.status !== 'active') fail('No such nation.');
    if (a.type !== 'legion' && a.type !== 'fleet') fail('Pick legion or fleet.');
    if (r.type === 'ice') fail('Nothing can stand on the ice.');
    if (a.type === 'legion' && r.type !== 'land') fail('Legions stand on land.');
    if (a.type === 'fleet' && !(r.type === 'sea' || r.coastal)) fail('Fleets need sea or a coast.');
    if (this.w.units.some((u) => u.region === r.id)) fail('That region already has a unit.');
    const spec = a.kind ? this.era.units.find((u) => u.id === a.kind && u.base === a.type) : undefined;
    this.w.units.push({ region: r.id, nation, type: a.type, ...(spec && spec.tier !== 'basic' ? { kind: spec.id } : {}) });
    if (nation > 0 && r.type === 'land') this.w.owner[r.id] = nation;
    this.deps.save();
    return { ok: true };
  }
  adminRemoveUnit(t: Caller, a: { region: number }) {
    this.requireAdmin(t);
    const r = this.adminRegion(a.region);
    const before = this.w.units.length;
    this.w.units = this.w.units.filter((u) => u.region !== r.id);
    if (this.w.units.length === before) fail('There is no unit there.');
    for (const id of Object.keys(this.db.orders)) this.db.orders[+id] = this.db.orders[+id].filter((o) => o.unit !== r.id);
    this.deps.save();
    return { ok: true };
  }
  adminSetOwner(t: Caller, a: { region: number; nation: number }) {
    this.requireAdmin(t);
    const r = this.adminRegion(a.region);
    if (r.type !== 'land') fail('Only land can be owned.');
    const nation = Number(a.nation);
    if (nation !== 0 && this.nation(nation)?.status !== 'active') fail('No such nation.');
    this.w.owner[r.id] = nation;
    this.deps.save();
    return { ok: true };
  }
  adminSetAdmin(t: Caller, a: { user: string; admin: boolean }) {
    const me = this.requireAdmin(t);
    const u = this.db.users.find((x) => x.id === String(a.user)) ?? fail('No such player.');
    if (u!.id === me.id && !a.admin) fail('You cannot remove your own admin rights.');
    if (!a.admin && u === this.db.users[0]) fail('The host stays an admin.');
    u!.isAdmin = !!a.admin;
    this.deps.save();
    return { ok: true };
  }

  // Who may moderate: admins, and the host of a private world even when they have no admin tools.
  private moderates(u: User) { return u.isAdmin || (!!this.root && this.db.users[0]?.id === u.id); }
  private requireModerator(t: Caller) {
    const u = this.requireUser(t);
    if (!this.moderates(u)) fail('Only a world admin can do that.');
    return u;
  }
  adminPlayers(t: Caller) {
    this.requireModerator(t);
    const banned = this.db.banned ?? {};
    return {
      players: this.db.users.filter((u) => !banned[u.id]).map((u) => ({
        id: u.id, username: u.username, isAdmin: u.isAdmin, moderates: this.moderates(u), nation: u.nationId ? this.nation(u.nationId)?.name ?? null : null,
        silencedUntil: (this.db.silenced?.[u.id] ?? 0) > this.deps.now() ? this.db.silenced![u.id] : 0,
      })),
      removed: Object.entries(banned).map(([id, b]) => ({ id, username: b.username })),
    };
  }
  adminReports(t: Caller) {
    const me = this.requireModerator(t);
    const name = (id: string) => (this.root ?? this.db).users.find((x) => x.id === id)?.username ?? '?';
    return this.openReports(me.id).map((r) => ({
      ...r, byName: name(r.by), againstName: name(r.against),
      earlier: this.db.reported!.filter((x) => x.closedAt && x.against === r.against).length,
      shown: !!r.message && !r.world && this.db.messages.some((m) => m.id === r.message!.id),
    }));
  }
  adminCloseReport(t: Caller, a: { id: number }) {
    const me = this.requireModerator(t);
    const r = this.openReports(me.id).find((x) => x.id === Number(a.id)) ?? fail('That report is already closed.');
    r.closedAt = this.deps.now();
    this.deps.save();
    return { ok: true };
  }
  adminRemoveMessage(t: Caller, a: { id: number }) {
    this.requireModerator(t);
    const at = this.db.messages.findIndex((m) => m.id === Number(a.id) && m.from > 0);
    if (at < 0) fail('That message is already gone.');
    this.db.messages.splice(at, 1);
    if (!this.root) purgeOf(this.db).messages.push(Number(a.id));
    this.deps.save();
    return { ok: true };
  }
  /** Someone an admin may act against: not themselves, not another admin. */
  private target(t: Caller, id: unknown) {
    const me = this.requireModerator(t);
    const u = this.db.users.find((x) => x.id === String(id)) ?? fail('No such player.');
    if (u.id === me.id) fail('You cannot do that to yourself.');
    if (this.root && u === this.db.users[0]) fail('You cannot do that to the host.');
    if (u.isAdmin) fail('Remove their admin rights first.');
    return u;
  }
  /** hours = 0 lets the player write again. */
  adminSilence(t: Caller, a: { user: string; hours: number }) {
    const u = this.target(t, a.user);
    const hours = Math.max(0, Math.min(24 * 365, Number(a.hours) || 0));
    const list = this.db.silenced ??= {};
    if (hours) list[u.id] = this.deps.now() + hours * 3600000;
    else delete list[u.id];
    this.deps.save();
    return { until: list[u.id] ?? 0 };
  }
  /** Removes a player; the computer takes over their nation. They can't come back until an admin lets them.
   *  On the public world, where accounts live, this suspends the whole account. */
  adminKick(t: Caller, a: { user: string; rename?: boolean }) {
    const u = this.target(t, a.user);
    const n = u.nationId ? this.nation(u.nationId) : undefined;
    if (n && this.db.lobby) this.withdraw(n);
    else if (n && n.owner === u.id) {
      handOver(this.db, n);
      n.formerOwner = u.id;
      if (a.rename) {
        const used = new Set(this.w.nations.map((x) => x.name));
        const culture = cultureById(n.culture)!;
        n.name = culture.nations.find((x) => !used.has(x)) ?? `${culture.name} Republic ${n.id}`;
        n.motto = '';
        n.flag = suggestFlags(mulberry32(n.id), n.culture, n.color, 1)[0];
      }
      if (n.status === 'active') this.post('world', 0, `The computer now leads ${n.name}.`);
    }
    u.nationId = null;
    if (this.root) this.db.users = this.db.users.filter((x) => x !== u);
    (this.db.banned ??= {})[u.id] = { username: u.username, at: this.deps.now() };
    delete this.db.silenced?.[u.id];
    for (const r of this.db.reported ?? []) if (r.against === u.id) r.closedAt ??= this.deps.now();
    this.deps.save();
    return { ok: true };
  }
  adminLetBack(t: Caller, a: { user: string }) {
    this.requireModerator(t);
    if (!this.db.banned?.[String(a.user)]) fail('That player was not removed.');
    delete this.db.banned![String(a.user)];
    this.deps.save();
    return { ok: true };
  }

  // ---------------- deleting an account ----------------
  wasDeleted(id: string) { return this.db.gone?.[id] !== undefined; }
  /** Erases someone who signed in but never picked a name, so has no profile here. */
  forgetLogin(id: string, a: { confirm?: string }) {
    if (String(a?.confirm ?? '').trim().toLowerCase() !== 'delete') fail('Type “delete” to confirm.');
    eraseEverywhere(this.db, id, this.deps.now());
    this.deps.save();
    return { ok: true };
  }
  private deleteAccount(u: User, a: { confirm?: string }) {
    const others = this.db.users.filter((x) => x.id !== u.id && !this.db.banned?.[x.id]);
    if (u.isAdmin && others.length && !others.some((x) => x.isAdmin)) fail('You are the only admin of the public world. Make someone else an admin first.');
    return this.forgetLogin(u.id, a);
  }

  // ---------------- seeding ----------------
  seedBots(count: number, seed = 99) {
    const r = mulberry32(seed);
    for (let i = 0; i < count; i++) {
      const culture = CULTURES[i % CULTURES.length];
      const spots = this.startSpots(undefined, { culture: culture.id }).filter((s) => this.setup.quick || !s.frontier);
      if (!spots.length) continue;
      const spot = pick(r, spots);
      const used = new Set(this.w.nations.map((n) => n.name));
      const name = culture.nations.find((x) => !used.has(x)) ?? `${culture.name} Republic ${i}`;
      const color = PIGMENTS[i % PIGMENTS.length];
      this.createNation({ culture: culture.id, region: spot.region, name, motto: '', color, flag: suggestFlags(r, culture.id, color, 1)[0] }, null, true);
    }
    this.deps.save();
  }

  // RPC whitelist
  static readonly methods = ['setPin', 'relocate', 'signup', 'login', 'logout', 'me', 'world', 'nationPage', 'reports', 'chronicle', 'startSpots', 'found', 'startGame', 'leaveLobby', 'setFlag', 'myState', 'setOrders', 'setReady', 'setStanding',
    'resolveNow', 'setTickSchedule', 'channels', 'messages', 'send', 'createCoalition', 'inviteToCoalition', 'joinCoalition', 'leaveCoalition', 'myInvites', ...SAFETY_METHODS,
    'adminOverview', 'adminAdvance', 'adminToMuster', 'adminSetOpenTick', 'adminSetAutoResolve', 'adminSetProtection', 'adminPlaceUnit', 'adminRemoveUnit', 'adminSetOwner', 'adminSetAdmin'] as const;
  async call(method: string, token: Caller, args: any): Promise<any> {
    // The account belongs to the original world. Each membership has its own privileges.
    if (['listWorlds', 'createWorld', 'joinWorld', 'deleteWorld', 'deleteAccount'].includes(method)) {
      const user = this.requireUser(token);
      if (method === 'deleteAccount') return this.deleteAccount(user, args ?? {});
      if (this.db.banned?.[user.id]) {
        if (method === 'listWorlds') return [];
        fail(SUSPENDED);
      }
      const rooms = this.db.rooms ??= [];
      const member = (admin: boolean) => ({ ...user, hash: '', email: '', nationId: null, isAdmin: admin });
      if (method === 'createWorld') {
        const name = String(args?.name ?? '').trim();
        if (!name || name.length > 48) fail('Enter a world name up to 48 characters.');
        if (rooms.filter(r => r.db.users[0]?.id === user.id).length >= 10) fail('You already host ten worlds.');
        const setup = normalizeSetup(args?.setup);
        const map = mapFor(setup, this.map);
        const db = newDb(map, this.deps.now(), setup.quick ? { tickEveryMinutes: setup.quick.minutes, rolling: true } : setup.pace === 'twice' ? { tickEveryMinutes: 720 } : setup.pace === 'manual' ? { manual: true } : {});
        db.worldName = name;
        db.setup = setup;
        db.mapSeed = map.seed;
        // the host of a quick game plays it, so they get no admin tools
        db.users.push(member(!setup.quick));
        if (setup.quick) { db.lobby = true; db.world.nextTickAt = Number.MAX_SAFE_INTEGER; }
        else if (setup.bots !== 'none') new Game(db, map, this.deps).seedBots(botCount(setup.bots, setup.size), setup.seed);
        const id = this.deps.token();
        rooms.push({ id, name, invite: this.deps.token(), db });
        this.deps.save();
        return { id };
      }
      if (method === 'joinWorld') {
        const room = rooms.find(r => r.invite === args?.invite) ?? fail('Invalid invitation code.');
        if (room.db.banned?.[user.id]) fail('An admin removed you from this world.');
        if (!room.db.users.some(u => u.id === user.id)) {
          const { quick, size } = setupOf(room.db);
          if (quick && !room.db.lobby) fail('This game has already started.');
          if (quick && room.db.users.length >= QUICK_SEATS[size as QuickSize]) fail('This game is full.');
          room.db.users.push(member(false));
          this.deps.save();
        }
        return { id: room.id };
      }
      if (method === 'deleteWorld') {
        // named `world`, not `roomId`: clients add the world being played to every call as roomId
        const at = rooms.findIndex(r => r.id === args?.world && r.db.users.some(u => u.id === user.id));
        if (at < 0) fail('You do not belong to that world.');
        if (rooms[at].db.users[0].id !== user.id) fail('Only the host can delete this world.');
        rooms.splice(at, 1);
        this.deps.save();
        return { ok: true };
      }
      return rooms.flatMap(r => {
        const u = r.db.users.find(u => u.id === user.id);
        return u ? [{ id: r.id, name: r.name, host: r.db.users[0].id === user.id, waiting: !!r.db.lobby,
          invite: setupOf(r.db).quick ? (r.db.lobby && r.db.users[0].id === user.id ? r.invite : undefined) : u.isAdmin ? r.invite : undefined,
          outcome: r.db.world.outcome, day: r.db.world.outcome?.day ?? r.db.world.day, members: r.db.users.length, setup: setupOf(r.db) }] : [];
      });
    }
    if (args?.roomId && !['signup','login','logout'].includes(method)) {
      const user = this.userBy(token);
      const room = this.db.rooms?.find(r => r.id === args.roomId);
      if (!user || this.db.banned?.[user.id] || !room?.db.users.some(u => u.id === user.id)) fail('Select a world you belong to.');
      const { roomId, ...rest } = args;
      const child = new Game(room!.db, this.roomMap(room!.db), this.deps, this.db);
      const result = await child.call(method, { uid: user!.id }, rest);
      if (method === 'me') return { ...result, email: user!.email };
      return result;
    }
    if (!(Game.methods as readonly string[]).includes(method)) fail('Unknown action.');
    this.maybeTick();
    const caller = this.userBy(token);
    if (caller && !this.root && this.db.banned?.[caller.id] && !['me', 'world', 'nationPage', 'reports', 'chronicle', 'startSpots', 'myState', 'logout', 'login', 'signup'].includes(method)) fail(SUSPENDED);
    if (this.db.lobby && !LOBBY_METHODS.includes(method)) fail('The game has not started yet.');
    if (this.w.outcome && ![...SAFETY_METHODS as readonly string[], 'me','world','nationPage','reports','chronicle','myState','channels','messages','send','myInvites','adminOverview','logout','login','signup'].includes(method)) fail('This world has finished.');
    return await (this as any)[method](token, args ?? {});
  }
}

/** What works while a quick game waits for players. */
const LOBBY_METHODS: readonly string[] = [...SAFETY_METHODS, 'me', 'world', 'nationPage', 'chronicle', 'reports', 'startSpots', 'found', 'startGame', 'leaveLobby', 'setFlag', 'myState', 'channels', 'messages', 'send', 'myInvites'];
function botCount(bots: WorldSetup['bots'], size: WorldSetup['size']) {
  const n = SIZES[size].bots;
  return bots === 'few' ? Math.max(2, Math.round(n / 4)) : n;
}
function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }
function listNames(a: string[]) { return a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; }
function normalizeOrder(o: any): Order | null {
  if (!o || typeof o !== 'object') return null;
  const unit = Number(o.unit);
  if (!Number.isInteger(unit)) return null;
  switch (o.kind) {
    case 'hold': return { kind: 'hold', unit };
    case 'move': return Number.isInteger(o.to) ? { kind: 'move', unit, to: o.to } : null;
    case 'support': return Number.isInteger(o.target) ? { kind: 'support', unit, target: o.target, to: Number.isInteger(o.to) ? o.to : undefined } : null;
    case 'convoy': return Number.isInteger(o.target) && Number.isInteger(o.to) ? { kind: 'convoy', unit, target: o.target, to: o.to } : null;
  }
  return null;
}
