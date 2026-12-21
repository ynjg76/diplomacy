import { useEffect, useRef, useState } from 'react';
import { reducedMotion, useReveal } from "../components/Motion";
import { ArrowUp, ArrowRight, BookOpen, ChevronRight, Clock3, MapPin, MoveRight, Pause, Play, RotateCcw, UsersRound } from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import { useApp, useNow, fmtCountdown } from '../state';
import { TopNav } from '../components/Nav';
import { AtlasPreview } from '../components/AtlasPreview';
import { GlobeHost } from '../components/GlobeHost';
import { Flag } from '../components/Art';
import { Piece } from '../components/Piece';
import type { GlobeView } from '../globe/GlobeView';
import { DayCycle, EraShowcase, WorldBuilder } from '../components/Showcase';

const lobbyDistance = 4.15;
const lessons = [
  ['Attack','A tie keeps the city safe','Your legion attacks a free city. Both sides have one point of strength. The garrison stays and your legion stays where it started.','1 against 1 · Blocked'],
  ['Support','One ally tips the balance','A neighbouring legion supports the same attack. If that support holds, the combined force beats the garrison and takes the city.','2 against 1 · Captured'],
  ['Cut support','A diversion saves the city','A rival attacks the supporting legion from another region. That cuts its support, even if the rival fails to move in.','1 against 1 · Blocked'],
  ['Convoy','A fleet opens a new route','Your legion orders a move across the sea. The fleet orders a matching convoy. If the fleet stays in place, the legion reaches the empty coast.','Route intact · Landed'],
];

function Training() {
  const board = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const observer = new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){setRun(r=>r+1); observer.disconnect()}
    },{threshold:.35});
    if(board.current) observer.observe(board.current);
    return ()=>observer.disconnect();
  },[]);
  const [run, setRun] = useState(0);
  return <Tabs.Root ref={board} data-reveal="" className="training" defaultValue="0">
    <div className="lessonTitle"><h2>Try an order on Terra</h2><a href="#/manual">Full rules <ChevronRight size={16}/></a></div>
    <Tabs.List aria-label="Order scenarios">{lessons.map(([name],i)=>
      <Tabs.Trigger key={name} value={String(i)}>{name}</Tabs.Trigger>)}</Tabs.List>
    {lessons.map(([name,title,body,result],i)=><Tabs.Content key={name} value={String(i)}>
      <div className={'practice scenario'+i} key={run} aria-hidden>
        <div className="tile origin"><small>Start</small><Piece name="legion" size={60}/></div>
        <div className="tile middle">{i===3?<Piece name="fleet" size={66}/>:<span className="pathDots">•••••</span>}</div>
        <div className="tile fort"><small>{i===3?"Coast":"Free city"}</small><Piece name="holding" size={62}/></div>
        {(i===1||i===2)&&<div className="tile ally"><small>Ally</small><Piece name="legion" size={48}/></div>}
        {i===2&&<div className="tile rival"><small>Rival</small><Piece name="move" size={46}/></div>}
      </div>
      <section><h3>{title}</h3><p>{body}</p><div className="result"><strong key={run}>{result}</strong>
      <button onClick={()=>setRun(r=>r+1)}><RotateCcw size={16}/>Replay</button></div></section>
    </Tabs.Content>)}
  </Tabs.Root>;
}

export function Landing() {
  const {world,map,api,me} = useApp();
  const now = useNow();
  const lobby = useRef<HTMLElement>(null);
  const play = useRef<HTMLAnchorElement>(null);
  const [docked,setDocked] = useState(false);
  const destination = me ? '#/play' : '#/signup';
  const action = world?.outcome ? 'View results' : me?.nationId ? 'Resume game' : 'Found a nation';
  useReveal(lobby);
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
            if(world) v.setWorld(world.owner,world.nations,world.units);
            const start=map.regions.find(r=>r.holding && Math.abs(r.lat)<25);
            if(start) v.flyTo(start.id,lobbyDistance);
            v.onClick=inspect;
          }}/>
        </div>
        <div className="mapLegend">
          <button aria-label={rotating?'Pause rotation':'Rotate globe'} title={rotating?'Pause rotation':'Rotate globe'} onClick={()=>setRotating(!rotating)}>{rotating?<Pause size={13} fill="currentColor"/>:<Play size={13} fill="currentColor"/>}</button>
          {current ? <><b>{current.name}</b><code>{Math.abs(current.lat).toFixed(1)}°{current.lat<0?"S":"N"} {Math.abs(current.lon).toFixed(1)}°{current.lon<0?"W":"E"}</code>{owner?owner.name:current.holding?'Free city':current.terrain}
            <button onClick={()=>{view.current?.flyTo(current.id,lobbyDistance);setRegion(null)}}>Reset</button></> : 'Drag to spin · Select a region'}
        </div>
      </div>
      <section className="launch">
        <h1>Dominion</h1>
        <p>Make deals with rival nations and send secret orders. When the day ends, every army moves at once.</p>
        <div className="almanac">
          <div className="liveLine">{world && <i/>}{world?.name ?? 'Terra'} <span>Day {world?.outcome?.day ?? world?.day ?? '…'}</span></div>
          {world && <div className="deadline"><Clock3 size={16} aria-hidden/>{world.outcome ? 'Game finished' : world.settings.manual ? 'Host-run turns' : <>Next turn <time>{fmtCountdown(world.nextTickAt-now)}</time></>}</div>}
        </div>
        <a ref={play} className="launchPlay" href={destination}>{action}<MoveRight size={28} strokeWidth={1.7}/></a>
        <div className="launchLinks">
          {!api.demo && <a href="#/worlds"><UsersRound size={18}/>Create or join a world</a>}
          <button onClick={()=>document.querySelector('.training')?.scrollIntoView({behavior:reducedMotion()?'instant':'smooth'})}><BookOpen size={18}/>Learn the orders</button>
        </div>
      </section>
    </div>
    <section className="dispatches" aria-labelledby="leaders-title">
      <div className="leadersHead">
        <h2 id="leaders-title">Leading nations</h2>
        {leaders.length > 0 && <span><MapPin size={15}/>Select a nation to visit its {leaders.every(n=>n.capital!=null)?'capital':'territory'}</span>}
      </div>
      {leaders.length===0 ? <p>{world ? 'No nations have been founded yet.' : 'Loading nations…'}</p> :
        <div className="leaders">{leaders.map((n,i)=>{
          const id = n.capital ?? world?.owner.findIndex(o=>o===n.id) ?? -1;
          return <button key={n.id} disabled={id<0} onClick={()=>{
            inspect(id);
            lobby.current?.querySelector('.planet')?.scrollIntoView({block:'center'});
          }}>
            <small>{i+1}</small><Flag flag={n.flag} width={54}/>
            <span><b>{n.name}</b>{n.capital != null && <><em>{map.regions[n.capital].name}</em>&nbsp;· </>}{n.holdings}&nbsp;{n.holdings===1?'holding':'holdings'}</span>
            {id>=0 && <ChevronRight size={17}/>}
          </button>;
        })}</div>}
    </section>
    <EraShowcase/>
    <DayCycle/>
    <Training/>
    <WorldBuilder canCreate={!api.demo}/>
    <div className={docked ? 'playDock visible' : 'playDock'} aria-hidden={!docked}>
      <button tabIndex={docked ? 0 : -1} aria-label="Back to top" onClick={()=>{
        play.current?.focus({preventScroll:true});
        window.scrollTo({top:0,behavior:reducedMotion()?'instant':'smooth'});
      }}><ArrowUp size={19}/></button>
      {world && <span>{world.outcome ? 'Game finished' : world.settings.manual ? 'Host-run turns' : <>Next turn <time>{fmtCountdown(world.nextTickAt-now)}</time></>}</span>}
      <a tabIndex={docked ? 0 : -1} href={destination}>{action}<ArrowRight size={18}/></a>
    </div>
  </main></>;
}
