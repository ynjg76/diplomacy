// Visual theme: the default atlas look, or a blocky pixel-art look. Stored per browser and
// applied as <html data-theme>, so CSS and the globe can both follow it.
import { useEffect, useState } from 'react';
import { prefs } from './state.tsx';

export type Theme = 'atlas' | 'pixel';
const KEY = 'dominion.theme';
const listeners = new Set<(t: Theme) => void>();

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'pixel' ? 'pixel' : 'atlas';
}
export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  prefs.set(KEY, t);
  listeners.forEach((f) => f(t));
}
/** Apply the saved theme before the first paint. `?theme=pixel` in the address overrides it. */
export function initTheme() {
  const q = new URLSearchParams(location.search).get('theme');
  const saved = q === 'pixel' || q === 'atlas' ? q : prefs.get(KEY);
  document.documentElement.dataset.theme = saved === 'pixel' ? 'pixel' : 'atlas';
}
export function onTheme(f: (t: Theme) => void) { listeners.add(f); return () => { listeners.delete(f); }; }
export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, setT] = useState<Theme>(getTheme());
  useEffect(() => onTheme(setT), []);
  return [t, setTheme];
}
