// Supabase Auth in the browser. Sign-up, log-in, log-out, Google/Discord, and password reset go
// to Supabase; every game action goes to the game API with the player's access token.
// The game API is either the Node server (/api/rpc) or the Supabase Edge Function used by the
// GitHub Pages site (VITE_API_BASE=https://<project>.supabase.co/functions/v1/game).
import { createClient, type Provider, type SupabaseClient } from '@supabase/supabase-js';
import type { GameMap } from '../shared/mapgen.ts';
import type { Api } from './api.ts';

export type OAuthProvider = 'google' | 'discord';
export interface AuthExtras {
  /** Sign-in providers switched on for this build (VITE_AUTH_PROVIDERS, e.g. "google,discord"). */
  providers: OAuthProvider[];
  oauth(p: OAuthProvider): Promise<void>;
  resetPassword(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  /** Called on sign-in, sign-out, and when the player arrives from a password-reset email. */
  onChange(cb: (event: string) => void): () => void;
}

const here = () => location.origin + location.pathname;

export class SupabaseApi implements Api {
  demo = false;
  auth: AuthExtras;
  private sb: SupabaseClient;
  constructor(url: string, key: string, private base: string, private mapUrl: string, providers: OAuthProvider[]) {
    this.sb = createClient(url, key, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const sb = this.sb;
    this.auth = {
      providers,
      async oauth(p) {
        const { error } = await sb.auth.signInWithOAuth({ provider: p as Provider, options: { redirectTo: here() } });
        if (error) throw new Error(error.message);
      },
      async resetPassword(email) {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: here() });
        if (error) throw new Error(error.message);
      },
      async updatePassword(password) {
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw new Error(error.message);
      },
      onChange(cb) {
        const { data } = sb.auth.onAuthStateChange((event) => { setTimeout(() => cb(event), 0); });
        return () => data.subscription.unsubscribe();
      },
    };
  }

  async call<T = any>(method: string, args?: any): Promise<T> {
    if (method === 'logout') sessionStorage.removeItem('dominion.room');
    if (method === 'signup') {
      const { data, error } = await this.sb.auth.signUp({
        email: String(args?.email ?? '').trim(), password: String(args?.password ?? ''),
        options: { data: { username: String(args?.username ?? '').trim() }, emailRedirectTo: here() },
      });
      if (error) throw new Error(error.message);
      // with email confirmation on (the Supabase default) there is no session until the link is clicked
      if (!data.session) return { pending: true } as T;
      return { me: await this.call('me') } as T;
    }
    if (method === 'login') {
      const login = String(args?.login ?? '').trim();
      if (!login.includes('@')) throw new Error('Log in with your email address.');
      const { error } = await this.sb.auth.signInWithPassword({ email: login, password: String(args?.password ?? '') });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email or password is not right.' : error.message);
      return { me: await this.call('me') } as T;
    }
    if (method === 'logout') { await this.sb.auth.signOut(); return { ok: true } as T; }
    if (method === 'deleteAccount') {
      const out = await this.request<T>(method, args);
      await this.sb.auth.signOut({ scope: 'local' }); // the login no longer exists on the server
      return out;
    }
    return this.request<T>(method, args);
  }

  private async request<T>(method: string, args?: any): Promise<T> {
    const { data } = await this.sb.auth.getSession();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
    // An older function ignores roomId. Use a separate route so it cannot apply private orders to Terra.
    const roomId = sessionStorage.getItem('dominion.room');
    const route = roomId ? 'private_' + method : method;
    const r = await fetch(`${this.base}/${route}`, { method: 'POST', headers, body: JSON.stringify({ args: { ...args, roomId } }) });
    let j: any = null;
    try { j = await r.json(); } catch { /* ignore */ }
    if (r.status === 401 && data.session) await this.sb.auth.signOut();
    if (roomId && j?.error === 'Unknown action.') {
      sessionStorage.removeItem('dominion.room');
      location.replace('#/worlds');
      location.reload();
    }
    if (j?.error === 'Select a world you belong to.') { sessionStorage.removeItem('dominion.room'); location.reload(); }
    if (!r.ok) throw new Error(j?.error || `Request failed (${r.status})`);
    if (method === 'world' && j.result && !j.result.name) j.result.name = 'Terra';
    return j.result as T;
  }

  async loadMap() {
    const r = await fetch(this.mapUrl);
    if (!r.ok) throw new Error('Could not load the map.');
    return (await r.json()) as GameMap;
  }
}
