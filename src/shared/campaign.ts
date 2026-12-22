import type { Coalition, DayReport, Nation } from './game.ts';
import type { WorldSetup } from './setup.ts';
import { finishQuick, quickObjective } from './quick.ts';

export const goals = {
  sandbox: 'Sandbox · no end date',
  domination: 'Domination · 40% of holdings',
  coalition: 'Coalition · 60% of holdings',
  timed: 'Timed · most holdings',
};
export const pins = ['Attack', 'Defend', 'Request support', 'Expansion', 'Danger'] as const;
export type Pin = typeof pins[number];
export type Outcome = { day: number; winners: number[]; headline: string };
export function objective(setup?: WorldSetup) {
  if (setup?.quick) return quickObjective(setup.quick);
  return setup?.victory === 'timed' ? 'Most holdings after ' + setup.duration + ' days' : goals[setup?.victory ?? 'sandbox'];
}

export function finish(s: WorldSetup, day: number, total: number, scores: Record<number, number>, nations: Nation[], coalitions: Coalition[], lastPlayed = day): Outcome | undefined {
  if (s.quick) return finishQuick(s.quick, day, total, scores, nations, lastPlayed);
  if (!total || !s.victory || s.victory === 'sandbox') return;
  const active = nations.filter(n => scores[n.id] > 0);
  if (s.victory === 'coalition') {
    for (const c of coalitions) {
      const winners = c.members.filter(id => scores[id] > 0);
      const count = winners.reduce((a, id) => a + scores[id], 0);
      if (winners.length >= 2 && count * 100 >= total * 60)
        return { day, winners, headline: c.name + ' wins with ' + count + ' of ' + total + ' holdings.' };
    }
    return;
  }
  const top = Math.max(0, ...Object.values(scores));
  if (s.victory === 'timed' ? day < (s.duration ?? 60) : top * 100 < total * 40) return;
  const leaders = active.filter(n => scores[n.id] === top);
  const names = leaders.map(n => n.name).join(' and ');
  return { day, winners: leaders.map(n => n.id), headline: !leaders.length ? 'The game ends in a draw.' :
    names + (leaders.length === 1 ? ' wins with ' : ' share victory with ') + top + (top === 1 ? ' holding.' : ' holdings.') };
}

export type Records = { since: number; peakLand: number; army: number; taken: number; lost: number; attacks: number; ended?: number };
export function recordDay(stats: Records, id: number, report: DayReport) {
  stats.taken += report.captures.filter(c => c.to === id).length;
  stats.lost += report.captures.filter(c => c.from === id).length;
  stats.army = Math.max(stats.army, ...[report.before, report.after].map(us => us.filter(u => u.nation === id).length));
  for (const r of report.results) {
    const o = r.order;
    if (r.nation === id && r.success && o.kind === 'move' && report.before.some(u => u.region === o.to && u.nation !== id)) stats.attacks++;
  }
}
