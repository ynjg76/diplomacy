// Quick games: a short private match. It opens as a lobby, starts only when the host starts it
// with enough players in, resolves turns as often as the host chose and always has an end condition.
import type { Outcome } from './campaign.ts';

/** Minutes between turns: the host may pick any whole number from a minute to a week. */
export const TURN_MINUTES = { min: 1, usual: 5, max: 7 * 24 * 60 };
/** Quick games muster every third turn, so an hour of play sees four musters rather than one. */
export const QUICK_MUSTER = 3;
/** With no orders from any player for this many turns (and at least half an hour), the game ends
 *  as if time had run out. */
export const idleTurns = (minutes: number) => Math.max(6, Math.ceil(30 / minutes));

export type QuickGoal = 'cities' | 'share' | 'last';
export type QuickSize = 'skirmish' | 'regional';
export interface QuickRules {
  /** Minutes each turn lasts, unless everyone seals sooner. */
  minutes: number;
  /** Players who must have a nation before the host can start. */
  players: number;
  goal: QuickGoal;
  /** The last turn, after which most cities wins. 0 = no limit (not for the cities goal). */
  turns: number;
  /** Percent of all cities that wins the share goal. */
  share: number;
}
export const QUICK_SEATS: Record<QuickSize, number> = { skirmish: 4, regional: 8 };
export const QUICK_GOALS: Record<QuickGoal, { label: string; text: string }> = {
  cities: { label: 'Most cities', text: 'Hold the most cities when the last turn ends.' },
  share: { label: 'City share', text: 'Be first to hold a set share of all cities.' },
  last: { label: 'Last nation standing', text: 'Take every rival’s last city.' },
};
export const TURN_LIMITS = [6, 12, 24, 36, 48];
export const SHARES = [30, 40, 50, 60, 75];

export function normalizeQuick(raw: any, size: QuickSize): QuickRules {
  const r = raw && typeof raw === 'object' ? raw : {};
  const goal: QuickGoal = Object.hasOwn(QUICK_GOALS, r.goal) ? r.goal : 'cities';
  return {
    goal,
    minutes: Number.isFinite(r.minutes) ? Math.max(TURN_MINUTES.min, Math.min(TURN_MINUTES.max, Math.round(r.minutes))) : TURN_MINUTES.usual,
    players: Number.isInteger(r.players) ? Math.max(2, Math.min(QUICK_SEATS[size], r.players)) : 2,
    turns: TURN_LIMITS.includes(r.turns) || (r.turns === 0 && goal !== 'cities') ? r.turns : 12,
    share: SHARES.includes(r.share) ? r.share : 40,
  };
}

/** "Day" in the long games, "Turn" in quick ones. */
export const turnWord = (setup?: { quick?: QuickRules }) => (setup?.quick ? 'Turn' : 'Day');
/** A length of time in words: "5 minutes", "1 hour 30 minutes", "2 days". */
export function duration(minutes: number) {
  const parts = ([[Math.floor(minutes / 1440), 'day'], [Math.floor(minutes / 60) % 24, 'hour'], [minutes % 60, 'minute']] as const)
    .filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? '' : 's'}`);
  return parts.slice(0, 2).join(' ');
}
export function quickObjective(q: QuickRules) {
  const limit = q.turns ? `, or most cities after ${q.turns} turns` : '';
  return q.goal === 'cities' ? `Most cities after ${q.turns} turns`
    : q.goal === 'share' ? `First to ${q.share}% of cities${limit}` : `Last nation standing${limit}`;
}

interface Contender { id: number; name: string; bot: boolean; lastOrdersDay: number }
export function finishQuick(q: QuickRules, turn: number, total: number, scores: Record<number, number>, nations: Contender[]): Outcome | undefined {
  const alive = nations.filter((n) => scores[n.id] > 0);
  const players = alive.filter((n) => !n.bot);
  const top = Math.max(0, ...alive.map((n) => scores[n.id]));
  const idle = turn - Math.max(0, ...players.map((n) => n.lastOrdersDay)) >= idleTurns(q.minutes);
  const over = alive.length < 2 || !players.length || idle || (q.turns > 0 && turn >= q.turns)
    || (q.goal === 'share' && top * 100 >= total * q.share);
  if (!over) return;
  const leaders = alive.filter((n) => scores[n.id] === top);
  const names = leaders.map((n) => n.name).join(' and ');
  const cities = `${top} ${top === 1 ? 'city' : 'cities'}`;
  return {
    day: turn, winners: leaders.map((n) => n.id),
    headline: !leaders.length ? 'The game ends in a draw.'
      : alive.length === 1 ? `${names} is the last nation standing.`
      : leaders.length === 1 ? `${names} wins with ${cities}.` : `${names} share victory with ${cities} each.`,
  };
}
