import { useEffect, useState } from 'react';
import { useApp, go } from '../state.tsx';
import { Seal } from './Art.tsx';

export function TopNav() {
  const { me, api, refreshMe } = useApp();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`topnav ${scrolled ? 'scrolled' : ''}`}>
      <a className="brand" href="#/"><Seal size={30} /> Dominion</a>
      <nav>
        {!api.demo && <a href="#/worlds">Worlds</a>}
        <a className="navlink" href="#/chronicle">Chronicle</a>
        <a className="navlink" href="#/manual">Game Manual</a>
        {me ? (
          <>
            <a href="#/play">{me.nationId ? 'Your nation' : 'Found a nation'}</a>
            <button className="btn small ghost" onClick={async () => { await api.call('logout'); await refreshMe(); go('/'); }}>Log out</button>
          </>
        ) : (
          <>
            <a href="#/login">Log in</a>
            <a className="btn small primary" href="#/signup">Sign up</a>
          </>
        )}
      </nav>
    </header>
  );
}
