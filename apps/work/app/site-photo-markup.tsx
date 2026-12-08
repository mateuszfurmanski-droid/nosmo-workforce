"use client";
import {useEffect,useRef,useState,type PointerEvent} from "react";
import {MARK_COLORS,normalizedPoint,paintMark,type MarkKind,type PhotoMark} from "./photo-markup";

export default function PhotoMarkup({blob,onSave,onClose}:{blob:Blob;onSave:(copy:Blob)=>Promise<void>;onClose:()=>void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const image=useRef<HTMLImageElement|null>(null);
 const active=useRef<{id:number;mark:PhotoMark}|null>(null);
 const [marks,setMarks]=useState<PhotoMark[]>([]);
 const [kind,setKind]=useState<MarkKind>("arrow");
 const [color,setColor]=useState<string>(MARK_COLORS[0]);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 function redraw(items:PhotoMark[],preview?:PhotoMark){
   const el=canvas.current,img=image.current,ctx=el?.getContext("2d");
   if(!el||!img||!ctx)return;
   ctx.clearRect(0,0,el.width,el.height);ctx.drawImage(img,0,0,el.width,el.height);
   for(const mark of items)paintMark(ctx,mark,el.width,el.height);
   if(preview)paintMark(ctx,preview,el.width,el.height);
 }
 useEffect(()=>{
   let alive=true;const url=URL.createObjectURL(blob),img=new Image();
   img.onload=()=>{if(!alive||!canvas.current)return;const ratio=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
     canvas.current.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.current.height=Math.max(1,Math.round(img.naturalHeight*ratio));
     image.current=img;redraw([]);setReady(true);};
   img.onerror=()=>{if(alive)setError("This image cannot be decoded for annotation.");};img.src=url;
   return()=>{alive=false;URL.revokeObjectURL(url);image.current=null;};
 },[blob]);
 useEffect(()=>{redraw(marks);},[marks,ready]);
 function point(e:PointerEvent<HTMLCanvasElement>){const r=e.currentTarget.getBoundingClientRect();return normalizedPoint(e.clientX-r.left,e.clientY-r.top,r.width,r.height);}
 function down(e:PointerEvent<HTMLCanvasElement>){if(!ready||busy||active.current||marks.length>=100||(e.pointerType==="mouse"&&e.button!==0))return;const p=point(e);e.currentTarget.setPointerCapture(e.pointerId);active.current={id:e.pointerId,mark:{kind,color,start:p,end:p}};}
 function move(e:PointerEvent<HTMLCanvasElement>){const a=active.current;if(!a||a.id!==e.pointerId)return;a.mark.end=point(e);redraw(marks,a.mark);}
 function end(e:PointerEvent<HTMLCanvasElement>){const a=active.current;if(!a||a.id!==e.pointerId)return;active.current=null;a.mark.end=point(e);if(Math.hypot(a.mark.end.x-a.mark.start.x,a.mark.end.y-a.mark.start.y)>0.005)setMarks(old=>[...old,a.mark]);else redraw(marks);}
 function cancel(e:PointerEvent<HTMLCanvasElement>){if(active.current?.id===e.pointerId){active.current=null;redraw(marks);}}
 async function save(){
   if(!canvas.current||!marks.length||busy||active.current)return;
   setBusy(true);setError("");
   try{const el=canvas.current;const copy=await new Promise<Blob>((resolve,reject)=>el.toBlob(b=>b?resolve(b):reject(new Error("Encoding failed")),"image/png"));await onSave(copy);}
   catch{setError("Annotated copy could not be saved. Original remains unchanged.");}
   finally{setBusy(false);}
 }
 return <section aria-label="Photo markup" style={{border:"1px solid var(--line)",padding:8,marginTop:10}}>
   <p>Draw on a copy. Your original photo is never changed.</p>
   <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
     {(["arrow","line","rectangle","circle"] as const).map(k=><button key={k} type="button" aria-pressed={kind===k} disabled={busy} onClick={()=>setKind(k)}>{k}</button>)}
     <label>Colour <select value={color} disabled={busy} onChange={e=>setColor(e.target.value)}>{MARK_COLORS.map((c,i)=><option value={c} key={c}>{["Red","Yellow","Cyan","White"][i]}</option>)}</select></label>
   </div>
   <canvas ref={canvas} aria-label="Draw annotation on photo" style={{display:"block",width:"100%",height:"auto",touchAction:"none",marginTop:8}} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}/>
   <p role="status">{marks.length} annotation{marks.length===1?"":"s"}</p>
   <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
     <button type="button" disabled={busy||!marks.length} onClick={()=>setMarks(old=>old.slice(0,-1))}>Undo</button>
     <button type="button" disabled={busy||!marks.length} onClick={()=>setMarks([])}>Clear</button>
     <button type="button" disabled={!ready||busy||!marks.length} onClick={save}>Save annotated copy</button>
     <button type="button" disabled={busy} onClick={onClose}>Cancel markup</button>
   </div>
   {error&&<p role="alert">{error}</p>}
 </section>;
}
