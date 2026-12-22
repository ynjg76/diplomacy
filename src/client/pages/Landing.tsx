import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from "../components/Motion";
import { ArrowUp, Pause, Play } from 'lucide-react';
import { useApp, useNow, fmtCountdown } from '../state';
import { TopNav } from '../components/Nav';
import { AtlasPreview } from '../components/AtlasPreview';
import { GlobeHost } from '../components/GlobeHost';
import { Flag } from '../components/Art';
import { Training } from '../components/Lessons';
import { setupOf } from '../../shared/setup';
import { turnWord } from '../../shared/quick';
import type { GlobeView } from '../globe/GlobeView';
import { DayCycle, EraShowcase, WorldBuilder } from '../components/Showcase';

const lobbyDistance = 4.15;

export function Landing() {
  const {world,map,api,me} = useApp();
  const now = useNow();
  const lobby = useRef<HTMLElement>(null);
  const play = useRef<HTMLAnchorElement>(null);
  const [docked,setDocked] = useState(false);
  const destination = me ? '#/play' : '#/signup';
  const action = world?.outcome ? 'View results' : me?.nationId ? 'Resume game' : 'Found a nation';
  useEffect(()=>{
    if (!play.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry])=>{
      setDocked(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(play.current);
    return ()=>observer.disconnect();
  }, []);
  const view = useRef<GlobeView|null>(null);
  const [rotating,setRotating] = useState(()=>!reducedMotion());
  const [region,setRegion] = useState<number|null>(null);
  const nations = world?.nations.filter(n=>n.status==='active').sort((a,b)=>b.holdings-a.holdings) ?? [];
  const leaders = nations.slice(0,5);
  const current = region === null ? null : map.regions[region];
  const owner = current && nations.find(n=>n.id===world?.owner[current.id]);
  useEffect(()=>{if(world) view.current?.setWorld(world.owner, world.nations, world.units)},[world]);
  useEffect(()=>view.current?.setAutoRotate(rotating),[rotating]);
  function inspect(id:number) {
    setRotating(false);
    setRegion(id);
    view.current?.flyTo(id,2.8);
  }
  return <><TopNav/><main ref={lobby} className="lobby">
    <div className="match">
      <div className="planet" onPointerDown={e=>{if(e.target instanceof HTMLCanvasElement) setRotating(false)}}>
        <div className="sphere">
          <GlobeHost fallback={<AtlasPreview rotating={rotating} region={region} inspect={inspect}/>} autoRotate={rotating} onReady={v=>{
            view.current=v;
            if(world) v.setEra(setupOf(world).era);
            if(world) v.setWorld(world.owner,world.nations,world.units);
            const start=map.regions.find(r=>r.holding && Math.abs(r.lat)<25);
            if(start) v.flyTo(start.id,lobbyDistance);
            v.onClick=id=>{v.ping(id);inspect(id)};
          }}/>
        </div>
        <div className="mapLegend">
          <button aria-label={rotating?'Pause rotation':'Rotate globe'} title={rotating?'Pause rotation':'Rotate globe'} onClick={()=>setRotating(!rotating)}>{rotating?<Pause size={13} fill="currentColor"/>:<Play size={13} fill="currentColor"/>}</button>
          {current ? <><b>{current.name}</b><code>{Math.abs(current.lat).toFixed(1)}°{current.lat<0?"S":"N"} {Math.abs(current.lon).toFixed(1)}°{current.lon<0?"W":"E"}</code>{owner?owner.name:current.holding?'Free city':current.terrain}
            <button onClick={()=>{view.current?.flyTo(current.id,lobbyDistance);setRegion(null)}}>Reset</button></> : 'Drag to spin, tap a region to inspect it'}
        </div>
      </div>
      <section className="launch">
        <h1>Dominion</h1>
        <p>Make deals with rival nations and send secret orders. When the day ends, every army moves at once.</p>
        <a ref={play} className="btn primary big launchPlay" href={destination}>{action}</a>
        <div className="launchLinks">
          {!api.demo && <a href="#/quick">Start a quick game</a>}
          {!api.demo && <a href="#/worlds">Create or join a world</a>}
          <button onClick={()=>document.querySelector('.training')?.scrollIntoView({behavior:reducedMotion()?'instant':'smooth'})}>Learn the orders</button>
        </div>
        <p className="turnLine">{world?.name ?? 'Terra'} is {world?.lobby ? 'waiting for players' : <>on {turnWord(world?.setup).toLowerCase()} {world?.outcome?.day ?? world?.day ?? '…'}</>}. {world && !world.lobby && (world.outcome ? 'The game has finished.' : world.settings.manual ? 'The host ends each turn.' : <>The next turn lands in <time>{fmtCountdown(world.nextTickAt-now)}</time>.</>)}</p>
      </section>
    </div>
    <section className="dispatches" aria-labelledby="leaders-title">
      <h2 id="leaders-title">Leading nations</h2>
      {leaders.length===0 ? <p>{world ? 'No nations have been founded yet.' : 'Loading nations…'}</p> :
        <div className="leaders">{leaders.map(n=>{
          const id = n.capital ?? world?.owner.findIndex(o=>o===n.id) ?? -1;
          return <button key={n.id} disabled={id<0} title={`Show ${n.name} on the globe`} style={{['--nc' as any]:n.color}} onClick={()=>{
            inspect(id);
            lobby.current?.querySelector('.planet')?.scrollIntoView({block:'center'});
          }}>
            <Flag flag={n.flag} width={54}/>
            <span><b>{n.name}</b>{n.holdings} {n.holdings===1?'holding':'holdings'}{n.capital != null && <>, capital {map.regions[n.capital].name}</>}</span>
          </button>;
        })}</div>}
    </section>
    <EraShowcase/>
    <DayCycle/>
    <Training/>
    <WorldBuilder canCreate={!api.demo}/>
    <footer className="siteFoot"><a href="#/manual">How to play</a><a href="#/privacy">Privacy</a></footer>
    <div className={docked ? 'playDock visible' : 'playDock'} aria-hidden={!docked}>
      <button tabIndex={docked ? 0 : -1} aria-label="Back to top" onClick={()=>{
        play.current?.focus({preventScroll:true});
        window.scrollTo({top:0,behavior:reducedMotion()?'instant':'smooth'});
      }}><ArrowUp size={19}/></button>
      {world && <span>{world.outcome ? 'Game finished' : world.lobby ? 'Waiting for players' : world.settings.manual ? 'Host-run turns' : <>Next turn <time>{fmtCountdown(world.nextTickAt-now)}</time></>}</span>}
      <a tabIndex={docked ? 0 : -1} href={destination}>{action}</a>
    </div>
  </main></>;
}
