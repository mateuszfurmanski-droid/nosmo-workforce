"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";

const MIN = 1, MAX = 5;
function clamp(value:number) { return Math.min(MAX, Math.max(MIN,value)); }
export default function SitePhotoViewer({blob,alt,onClose}:{blob:Blob;alt:string;onClose:()=>void}) {
  const [url,setUrl]=useState("");
  const [zoom,setZoom]=useState(1);
  const viewport=useRef<HTMLDivElement>(null);
  const points=useRef(new Map<number,{x:number;y:number}>());
  const lastTap=useRef<{time:number;x:number;y:number}|null>(null);
  const zoomRef=useRef(1);
  const lastTouch=useRef(0);
  useEffect(()=>{const next=URL.createObjectURL(blob);setUrl(next);return()=>URL.revokeObjectURL(next);},[blob]);
  function changeZoom(value:number, x?:number,y?:number) {
    const next=clamp(value), previous=zoomRef.current;
    if(next===previous)return;
    const el=viewport.current;
    const rect=el?.getBoundingClientRect();
    const cx=x!==undefined&&rect?x-rect.left:(el?.clientWidth??0)/2;
    const cy=y!==undefined&&rect?y-rect.top:(el?.clientHeight??0)/2;
    const left=el?.scrollLeft??0, top=el?.scrollTop??0;
    zoomRef.current=next;setZoom(next);
    requestAnimationFrame(()=>{if(el){el.scrollLeft=(left+cx)*next/previous-cx;el.scrollTop=(top+cy)*next/previous-cy;}});
  }
  function down(e:PointerEvent<HTMLDivElement>){
    if(e.pointerType==="mouse"&&e.button!==0)return;
    if(e.pointerType!=="mouse")lastTouch.current=Date.now();
    e.currentTarget.setPointerCapture(e.pointerId);
    if(points.current.size===0&&e.pointerType!=="mouse"){
      const t=lastTap.current;
      if(t&&Date.now()-t.time<300&&Math.hypot(e.clientX-t.x,e.clientY-t.y)<25){changeZoom(zoomRef.current>1?1:2,e.clientX,e.clientY);lastTap.current=null;}
      else lastTap.current={time:Date.now(),x:e.clientX,y:e.clientY};
    }else if(points.current.size>0)lastTap.current=null;
    points.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
  }
  function move(e:PointerEvent<HTMLDivElement>){
    const old=points.current.get(e.pointerId);if(!old)return;
    const next={x:e.clientX,y:e.clientY};
    if(Math.hypot(next.x-old.x,next.y-old.y)>4)lastTap.current=null;
    const other=[...points.current.entries()].find(([id])=>id!==e.pointerId)?.[1];
    if(other&&points.current.size===2){
      const d0=Math.hypot(old.x-other.x,old.y-other.y),d1=Math.hypot(next.x-other.x,next.y-other.y);
      if(d0>4)changeZoom(zoomRef.current*d1/d0,(next.x+other.x)/2,(next.y+other.y)/2);
    }else if(points.current.size===1&&viewport.current){
      viewport.current.scrollLeft-=next.x-old.x;viewport.current.scrollTop-=next.y-old.y;
    }
    points.current.set(e.pointerId,next);
  }
  function end(e:PointerEvent<HTMLDivElement>){points.current.delete(e.pointerId);}
  return <section aria-label="Photo viewer" style={{marginTop:10,border:"1px solid var(--line)",padding:8}}>
    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      <button type="button" aria-label="Zoom out" disabled={zoom<=MIN} onClick={()=>changeZoom(zoom/1.5)}>−</button>
      <output aria-live="polite">{Math.round(zoom*100)}%</output>
      <button type="button" aria-label="Zoom in" disabled={zoom>=MAX} onClick={()=>changeZoom(zoom*1.5)}>+</button>
      <button type="button" onClick={()=>changeZoom(1)}>Reset zoom</button>
      <button type="button" onClick={onClose}>Close photo</button>
    </div>
    <div ref={viewport} tabIndex={0} aria-label="Zoomable photo, use plus or minus keys"
      style={{overflow:"auto",maxHeight:"52vh",minHeight:100,touchAction:"none",overscrollBehavior:"contain",cursor:zoom>1?"grab":"zoom-in"}}
      onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onDoubleClick={e=>{if(Date.now()-lastTouch.current>500)changeZoom(zoomRef.current>1?1:2,e.clientX,e.clientY);}}
      onKeyDown={e=>{if(e.key==="+"||e.key==="="){e.preventDefault();changeZoom(zoomRef.current*1.5);}else if(e.key==="-"){e.preventDefault();changeZoom(zoomRef.current/1.5);}else if(e.key==="0"){e.preventDefault();changeZoom(1);}else if(e.key==="Escape"){e.preventDefault();onClose();}}}>
      {url&&<img src={url} alt={alt} draggable={false} style={{display:"block",width:(zoom*100)+"%",maxWidth:"none",height:"auto",userSelect:"none",pointerEvents:"none"}}/>}
    </div>
    <small>Pinch, double tap or use the zoom buttons. Drag to inspect details.</small>
  </section>;
}
