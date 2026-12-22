import { Results } from './components/Campaign';
import { Worlds } from './pages/Worlds';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './interface.css';
import './terra.css';
import { makeApi, primeRaster, rasterFor, type Api } from './api.ts';
import { generateMap, type GameMap } from '../shared/mapgen.ts';
import { mapOptions, type WorldSetup } from '../shared/setup.ts';
import { AppProvider, prefs, useApp, useRoute } from './state.tsx';
import { Landing } from './pages/Landing.tsx';
import { Auth, ChooseName, ResetPassword } from './pages/Auth.tsx';
import { Found } from './pages/Found.tsx';
import { Play } from './pages/Play.tsx';
import { Chronicle, NationPage } from './pages/Info.tsx';
import { Account, Privacy, Suspended } from './pages/Account.tsx';
import { ManualPage } from './components/Manual.tsx';
import { TopNav } from './components/Nav.tsx';
import { Lobby, Sidelined } from './components/QuickGame.tsx';

document.documentElement.classList.toggle('night', prefs.get('dom-dark') === '1');
function Router() {
  const [route] = useRoute();
  const { me, world } = useApp();
  useEffect(() => { window.scrollTo(0, 0); }, [route]);
  if (route.startsWith('/reset')) return <ResetPassword />;
  if (route.startsWith('/privacy')) return <Privacy />;
  if (route.startsWith('/account')) return <Account />;
  if (me?.suspended && ['/play', '/found', '/worlds', '/quick'].some((r) => route.startsWith(r))) return <Suspended />;
  // signed in through Supabase but no ruler's name yet: ask for it before anything that needs one
  if (me?.needsName && (route.startsWith('/name') || route.startsWith('/play') || route.startsWith('/found') || route.startsWith('/login') || route.startsWith('/signup'))) return <ChooseName />;
  if (route.startsWith('/worlds') || route.startsWith('/quick')) return me?.needsName ? <ChooseName/> : <Worlds/>;
  if (route.startsWith('/play') || route.startsWith('/found')) {
    if (!world) return <div className="loader">Loading world…</div>;
    if (world.outcome) return <Results world={world}/>;
    if (world.setup?.quick && me) {
      const seated = me.nationId !== null;
      if (world.lobby && seated) return <Lobby world={world} />;
      if (world.lobby) return <Found />;
      if (!seated) return <Sidelined world={world} fallen={world.nations.find((n) => n.id === me.pastNation)?.name} />;
    }
  }
  if (route.startsWith('/play')) return <Play />;
  if (route.startsWith('/login')) return <Auth mode="login" />;
  if (route.startsWith('/signup')) return <Auth mode="signup" />;
  if (route.startsWith('/found')) return <Found />;
  if (route.startsWith('/chronicle')) return <Chronicle />;
  if (route.startsWith('/rules') || route.startsWith('/manual')) return <><TopNav /><ManualPage /></>;
  if (route.startsWith('/nation/')) return <NationPage id={Number(route.split('/')[2])} />;
  return <Landing />;
}

function Boot() {
  const [s, setS] = useState<{ api: Api; map: GameMap } | null>(null);
  const [err, setErr] = useState('');
  const [label, setLabel] = useState('Drawing the coasts of Terra…');
  useEffect(() => {
    (async () => {
      const api = await makeApi();
      // a private world may have its own generated map: build it here from its seed
      let map: GameMap | null = null;
      if (!api.demo && sessionStorage.getItem('dominion.room')) {
        const w = await api.call<{ name: string; setup?: WorldSetup }>('world').catch(() => null);
        const opts = w?.setup ? mapOptions(w.setup) : null;
        if (w?.setup && opts) {
          setLabel(`Drawing the coasts of ${w.name}…`);
          await new Promise((r) => setTimeout(r, 30));
          const g = generateMap(w.setup.seed, opts);
          primeRaster(g.map, g.raster);
          map = g.map;
        }
      }
      await new Promise((r) => setTimeout(r, 30)); // let the loader paint
      map ??= await api.loadMap();
      rasterFor(map);
      setS({ api, map });
    })().catch((e) => setErr(String(e?.message || e)));
  }, []);
  if (!s) return (
    <div className="loader"><div>
      <p className="smallcaps" style={{ fontSize: '1.2rem' }}>{err ? 'The map could not be drawn' : label}</p>
      {err && <p className="error">{err}</p>}
    </div></div>
  );
  return <AppProvider api={s.api} map={s.map}><Router /></AppProvider>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Boot /></StrictMode>);
