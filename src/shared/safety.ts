// Player safety: what is stored about reports, mutes, chat blocks and removed players, and how a
// person is erased. Plain functions over the JSON world, used by the Game class in game.ts.
import type { Db, Nation } from './game.ts';

export const REASONS = {
  abuse: 'Harassment or threats',
  hate: 'Hate speech',
  sexual: 'Sexual content',
  spam: 'Spam or scams',
  name: 'Offensive name, motto or flag',
  other: 'Something else',
} as const;
export type Reason = keyof typeof REASONS;

/** A player's report to the admins. The message is copied, so it survives chat being pruned. */
export interface PlayerReport {
  id: number; at: number; by: string; against: string; reason: Reason; note: string;
  nation: { id: number; name: string; motto: string };
  message?: { id: number; channel: string; body: string; at: number };
  /** Set when a private world's own admin was reported: the report goes to the admins of the public world. */
  world?: string;
  closedAt?: number;
}
export interface Safety {
  reported?: PlayerReport[];
  /** Who each player muted: user id -> user ids. Kept on the public world so it follows them everywhere. */
  mutes?: Record<string, string[]>;
  /** Chat blocks set by admins: user id -> when the block ends. */
  silenced?: Record<string, number>;
  /** Players an admin removed. On the public world this suspends the whole account. */
  banned?: Record<string, { username: string; at: number }>;
  /** Ids of recently deleted accounts, so an old login or a restored backup can't bring them back. */
  gone?: Record<string, number>;
  /** Rows the Postgres store still has to delete (see saveDb). */
  purge?: Purge;
}
export interface Purge { users: string[]; senders: number[]; messages: number[] }

/** Actions that keep working before a game starts and after it ends. */
export const SAFETY_METHODS = ['mute', 'unmute', 'myMutes', 'report', 'adminPlayers', 'adminReports', 'adminCloseReport', 'adminRemoveMessage', 'adminSilence', 'adminKick', 'adminLetBack'] as const;

const DAY = 86400000;
/** Deleted ids are remembered for longer than any backup is kept. */
export const GONE_DAYS = 30;
/** Handled reports are erased after this long. */
export const REPORT_DAYS = 90;

export const purgeOf = (db: Db): Purge => (db.purge ??= { users: [], senders: [], messages: [] });

/** The person behind a nation, also after an admin gave the nation to the computer. */
export const personOf = (n: Nation | undefined) => n?.owner ?? n?.formerOwner ?? null;

/** The computer takes over a nation whose player is gone, so the map doesn't change under everyone else. */
export function handOver(db: Db, n: Nation) {
  if (n.status === 'active') n.bot = true;
  n.owner = null;
  delete n.pins;
  delete db.orders[n.id];
  delete db.ready[n.id];
  for (const c of db.coalitions) {
    c.members = c.members.filter((m) => m !== n.id);
    c.invites = c.invites.filter((m) => m !== n.id);
  }
  db.coalitions = db.coalitions.filter((c) => c.members.length > 0);
}

/** Removes everything one world stores about a person. Returns the nations they led there. */
export function eraseFrom(db: Db, uid: string): number[] {
  const led = db.world.nations.filter((n) => personOf(n) === uid);
  for (const n of led) {
    if (n.owner === uid) handOver(db, n);
    delete n.formerOwner;
    n.motto = '';
  }
  const ids = led.map((n) => n.id);
  db.messages = db.messages.filter((m) => !ids.includes(m.from));
  delete db.reads[uid];
  delete db.silenced?.[uid];
  delete db.banned?.[uid];
  if (db.mutes) {
    delete db.mutes[uid];
    for (const [k, list] of Object.entries(db.mutes)) db.mutes[k] = list.filter((x) => x !== uid);
  }
  db.reported = db.reported?.filter((r) => r.by !== uid && r.against !== uid);
  for (const [t, id] of Object.entries(db.sessions)) if (id === uid) delete db.sessions[t];
  const email = db.users.find((u) => u.id === uid)?.email;
  if (email && db.settings.adminEmails) db.settings.adminEmails = db.settings.adminEmails.filter((e) => e.toLowerCase() !== email);
  db.users = db.users.filter((u) => u.id !== uid);
  return ids;
}

/** Erases a person from the public world and every private one. Hosted worlds pass to another member,
 *  or are deleted when nobody else is in them. `root` is the public world, which holds the accounts. */
export function eraseEverywhere(root: Db, uid: string, now: number) {
  const senders = eraseFrom(root, uid);
  const announce = (db: Db, body: string) => db.messages.push({ id: db.nextMessageId++, channel: 'world', from: 0, body, at: now });
  root.rooms = root.rooms?.filter((room) => {
    const host = room.db.users[0]?.id === uid ? room.db.users[0] : undefined;
    eraseFrom(room.db, uid);
    if (!room.db.users.length) return false;
    if (host) {
      const next = room.db.users.find((u) => u.isAdmin) ?? room.db.users[0];
      next.isAdmin ||= host.isAdmin; // a host without admin tools passes on none
      room.db.users = [next, ...room.db.users.filter((u) => u !== next)];
      announce(room.db, `The host deleted their account. ${next.username} is the new host.`);
    }
    return true;
  });
  // reports about a private world's admin are kept on the public world and were removed above
  (root.gone ??= {})[uid] = now;
  const purge = purgeOf(root);
  purge.users.push(uid);
  purge.senders.push(...senders);
}

/** Forgets old deleted ids, and erases anyone a restored backup brought back. True if it erased someone. */
export function sweep(root: Db, now: number) {
  let found = false;
  for (const [uid, at] of Object.entries(root.gone ?? {})) {
    const back = [root, ...(root.rooms ?? []).map((r) => r.db)].some((db) => db.users.some((u) => u.id === uid));
    if (back) { eraseEverywhere(root, uid, at); found = true; }
    else if (now - at > GONE_DAYS * DAY) delete root.gone![uid];
  }
  return found;
}

/** Drops handled reports after 90 days and keeps the list from growing without end. */
export function pruneReports(list: PlayerReport[], now: number) {
  const keep = list.filter((r) => !r.closedAt || now - r.closedAt < REPORT_DAYS * DAY);
  return keep.slice(-500);
}
