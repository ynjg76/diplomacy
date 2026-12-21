import { useState } from 'react';
import { Menu, X, LogOut } from 'lucide-react';
import { useApp, go, useRoute } from '../state';
import { ThemeSwitch } from './ThemeSwitch.tsx';

export function TopNav() {
  const { me, api, refreshMe } = useApp();
  const [route] = useRoute();
  const [open, setOpen] = useState(false);
  const links = [['/', 'Lobby'], ...(!api.demo ? [['/worlds','Worlds']] : []), ['/chronicle','Chronicle'], ['/manual','How to play']];
  return <header className="mast" onKeyDown={e=>{if(e.key==='Escape') setOpen(false)}}>
    <a className="wordmark" href="#/">Dominion</a>
    <nav id="site-links" className={open?'expanded':''}>
      {links.map(([path,label])=><a key={path} href={'#'+path} aria-current={route===path?'page':undefined} onClick={()=>setOpen(false)}>{label}</a>)}
    </nav>
    <div className="account"><ThemeSwitch />{me ? <>
      <a className="btn primary" href="#/play">{me.nationId?'Play':'Found a nation'}</a>
      <button aria-label="Log out" title="Log out" onClick={async()=>{await api.call('logout'); await refreshMe(); go('/')}}><LogOut size={18}/></button>
    </> : <><a href="#/login">Log in</a><a className="btn primary" href="#/signup">Sign up</a></>}</div>
    <button className="menuSwitch" aria-label="Navigation" aria-expanded={open} aria-controls="site-links" onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
  </header>;
}
