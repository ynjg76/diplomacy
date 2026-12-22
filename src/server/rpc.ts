// The game's RPC entry for Supabase-authenticated players. Shared by the Node server and the
// Supabase Edge Function so both behave the same.
import { Game, GameError, USERNAME_RULE, type Caller } from '../shared/game.ts';
import type { Identity } from './auth.ts';

/** Methods that only read. The Edge Function runs them without taking the world lock. */
export const READ_ONLY = new Set(['me', 'world', 'nationPage', 'reports', 'chronicle', 'startSpots', 'myState', 'channels', 'myInvites', 'adminOverview', 'adminReports', 'adminPlayers', 'myMutes']);
const LOCAL_AUTH = new Set(['signup', 'login', 'logout']);

export async function supabaseRpc(game: Game, method: string, args: unknown, who: Identity | null) {
  if (LOCAL_AUTH.has(method)) throw new GameError('Sign in through the login page.');
  let caller: Caller;
  // a login that outlives its deleted account counts as signed out
  if (who && game.wasDeleted(who.uid)) who = null;
  if (who) {
    caller = { uid: who.uid };
    if (game.hasUser(who.uid)) game.syncEmail(who.uid, who.email);
    else if (method === 'deleteAccount') return game.forgetLogin(who.uid, args as any);
    else if (method === 'claimName') return game.addExternalUser(who.uid, who.email, String((args as any)?.username ?? ''));
    else if (who.username && USERNAME_RULE.test(who.username.trim())) {
      // the name chosen at sign-up travels in the account metadata; use it if it is free
      try { game.addExternalUser(who.uid, who.email, who.username.trim()); } catch { /* taken: ask below */ }
    }
    if (!game.hasUser(who.uid) && method === 'me') {
      return { id: who.uid, username: '', email: who.email, isAdmin: false, nationId: null, pastNation: null, needsName: true, suggested: who.username ?? '' };
    }
  }
  if (method === 'claimName') throw new GameError(who ? 'You already have a name.' : 'Please log in first.');
  return (await game.call(method, caller, args)) ?? null;
}
