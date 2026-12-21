import { useEffect, useRef } from 'react';
import { RASTER_W as W, RASTER_H as H } from '../../shared/mapgen';
import { paintBase } from '../globe/paint';
import { useApp } from '../state';

const size = 512;
const rad = Math.PI / 180;

// Lobby only. On browsers without WebGL, project the same terrain and region
// raster onto a disc. Keep picking and drawing on the same pixel lookup.
export function AtlasPreview({ rotating, region, inspect }: {
  rotating: boolean; region: number | null; inspect: (id:number) => void;
}) {
  const {map,raster} = useApp();
  const canvas = useRef<HTMLCanvasElement>(null);
  const spin = useRef(rotating);
  const focus = useRef<(id:number)=>void>(null);
  const pick = useRef(inspect);
  useEffect(()=>{ spin.current = rotating; pick.current = inspect; },[rotating,inspect]);

  useEffect(()=>{
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const pixels = ctx.createImageData(size,size);
    const {rgba} = paintBase(map,raster,W,H);
    const ids = new Int32Array(size*size).fill(-1);
    let lon = 0, lat = 0;
    function draw() {
      const sin = Math.sin(lat), cos = Math.cos(lat);
      for(let i=0; i<ids.length; i++) {
        const x = (i%size+.5)*2/size-1, y = 1-(Math.floor(i/size)+.5)*2/size;
        const depth = 1-x*x-y*y;
        if(depth<0) continue;
        const z = Math.sqrt(depth);
        const u = Math.floor(W*(.5+(lon+Math.atan2(x,z*cos-y*sin))/(2*Math.PI)));
        const v = Math.floor(H*(.5-Math.asin(y*cos+z*sin)/Math.PI));
        const source = Math.min(H-1,v)*W + ((u%W)+W)%W;
        const id = ids[i] = raster[source];
        const edge = (ids[i-1]!==id || ids[i-size]!==id) && map.regions[id].type!=='sea';
        const light = (.79+.23*z-.06*x+.04*y)*(edge ? .68 : 1);
        for(let c=0;c<3;c++) pixels.data[i*4+c] = rgba[source*4+c]*light;
        pixels.data[i*4+3] = 255;
      }
      ctx.putImageData(pixels,0,0);
    }
    focus.current = id => {
      lon = map.regions[id].lon*rad;
      lat = map.regions[id].lat*rad;
      draw();
    };
    const start = map.regions.find(r=>r.holding && Math.abs(r.lat)<25);
    if(start) focus.current(start.id); else draw();

    let visible = false;
    const observer = new IntersectionObserver(([e])=>{visible=e.isIntersecting});
    observer.observe(el);
    const timer = window.setInterval(()=>{
      if(visible && spin.current && !document.hidden) { lon+=.005; draw(); }
    },100);
    let drag: {x:number;y:number;lat:number;lon:number} | undefined;
    el.onpointerdown = e => {
      el.setPointerCapture(e.pointerId);
      drag = {x:e.clientX,y:e.clientY,lat,lon};
    };
    el.onpointermove = e => {
      if(!drag) return;
      const scale = 2/el.clientWidth;
      lon = drag.lon-(e.clientX-drag.x)*scale;
      lat = Math.max(-Math.PI/2,Math.min(Math.PI/2,drag.lat+(e.clientY-drag.y)*scale));
      draw();
    };
    el.onpointerup = e => {
      if(drag && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) {
        const id = ids[Math.floor(e.offsetY*size/el.clientHeight)*size+Math.floor(e.offsetX*size/el.clientWidth)];
        if(id>=0) pick.current(id);
      }
      drag = undefined;
    };
    el.onpointercancel = ()=>{drag=undefined};
    return ()=>{
      observer.disconnect();
      clearInterval(timer);
      el.onpointerdown=el.onpointermove=el.onpointerup=el.onpointercancel=null;
    };
  },[map,raster]);
  useEffect(()=>{if(region!==null) focus.current?.(region)},[region]);
  return <canvas className="atlasPreview" aria-label="World terrain preview" ref={canvas} width={size} height={size}/>;
}
