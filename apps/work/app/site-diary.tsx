"use client";
import {useEffect,useState} from "react";
import {emptyDiary,validateDiary,parseDiary,selectDiary,exportDiary,type DiaryDraft,type DiaryFields} from "./site-diary-model";
import {localDay} from "./site-safety-actions";
import {downloadSiteReport,renderSiteReport,type ReportItem} from "./site-report";
import DictateNote from "./dictate-note";

const KEY="nosmo-site-diary-drafts-v1";
const read=()=>parseDiary(localStorage.getItem(KEY));
const field={display:"grid",gap:4,marginTop:10};
const input={width:"100%",boxSizing:"border-box" as const,minHeight:40,padding:8,border:"1px solid var(--line)",borderRadius:6,background:"var(--card)",color:"var(--ink)"};
const notice="Local draft notes only. Not an approved timesheet, verified progress record or contractual site report. No automatic upload.";
export default function SiteDiary(){
 const [rows,setRows]=useState<DiaryDraft[]>([]);
 const [form,setForm]=useState<DiaryFields>(()=>emptyDiary(localDay(new Date())));
 const [editing,setEditing]=useState<DiaryDraft|null>(null);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [siteFilter,setSiteFilter]=useState("");
 const [dayFilter,setDayFilter]=useState("");
 useEffect(()=>{try{setRows(read());setReady(true);}catch{setError("Diary drafts could not be loaded; existing data has not been overwritten.");}},[]);
 function change(key:keyof DiaryFields,value:string){setForm(old=>({...old,[key]:value}));}
 function reset(){setForm(old=>emptyDiary(old.day,old.site));setEditing(null);}
 function save(){
   if(!ready)return;
   setMessage("");
   const clean=Object.fromEntries(Object.entries(form).map(([k,v])=>[k,v.trim()])) as DiaryFields;
   const issue=validateDiary(clean);if(issue){setError(issue);return;}
   try{
     const existing=read(),prior=existing.find(r=>r.id===editing?.id);
     if(editing&&(!prior||prior.updatedAt!==editing.updatedAt))throw Error("Draft changed");
     const stamp=new Date().toISOString();
     const record:DiaryDraft={...clean,id:prior?.id??crypto.randomUUID(),status:"draft",recordedAt:prior?.recordedAt??stamp,updatedAt:stamp};
     const next=[record,...existing.filter(r=>r.id!==record.id)];
     localStorage.setItem(KEY,JSON.stringify(next));setRows(next);reset();setError("");setMessage("Site diary draft saved locally.");
   }catch{setError("Diary draft not saved. Reload if another tab changed it, or retain your notes separately.");}
 }
 function remove(row:DiaryDraft){
   if(!ready||!window.confirm("Delete this local diary draft?"))return;
   try{
     const existing=read(),prior=existing.find(r=>r.id===row.id);
     if(!prior||prior.updatedAt!==row.updatedAt)throw Error("Draft changed");
     const next=existing.filter(r=>r.id!==row.id);localStorage.setItem(KEY,JSON.stringify(next));setRows(next);if(editing?.id===row.id)reset();setError("");setMessage("Local diary draft deleted.");
   }catch{setError("Diary draft not deleted. Reload to check the latest records.");}
 }
 const filtered=selectDiary(rows,siteFilter,dayFilter);
 function download(){
   const url=URL.createObjectURL(new Blob([JSON.stringify(exportDiary(filtered,new Date().toISOString()),null,2)],{type:"application/json"}));
   const a=document.createElement("a");a.href=url;a.download="nosmo-site-diary-drafts-v1.json";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function report(){
   const items:ReportItem[]=filtered.map(r=>({heading:r.day+" — "+r.site,fields:[["Status","DRAFT"],["Object / location",r.object||"Not recorded"],["Work",r.work],["Personal hours (self-reported)",r.hours||"Not recorded"],["Deliveries",r.deliveries||"Not recorded"],["Delays / blockers",r.delays||"Not recorded"],["Next work",r.next||"Not recorded"],["Record ID",r.id],["Updated",r.updatedAt]]}));
   downloadSiteReport(renderSiteReport("Site diary draft report",notice,items,new Date().toISOString()),"nosmo-site-diary-drafts.html");
 }
 const textAreas=[["work","Work carried out (required)",4000],["deliveries","Deliveries / materials",2000],["delays","Delays / blockers",2000],["next","Next work / handover",2000]] as const;
 return <section aria-label="Site diary draft register">
   <p>{notice}</p><small>Use the same site and object reference as Work Camera. Photos remain in the separate gallery; no attachment or verified linkage yet.</small>
   <label style={field}>Site / project (required)<input style={input} maxLength={120} value={form.site} onChange={e=>change("site",e.target.value)}/></label>
   <label style={field}>Object / location<input style={input} maxLength={120} value={form.object} onChange={e=>change("object",e.target.value)}/></label>
   <label style={field}>Work date<input style={input} type="date" value={form.day} onChange={e=>change("day",e.target.value)}/></label>
   <label style={field}>Personal hours (optional)<input style={input} inputMode="decimal" maxLength={5} value={form.hours} onChange={e=>change("hours",e.target.value)}/></label>
   {textAreas.map(([key,label,maxLength])=><div key={key}><label style={field}>{label}<textarea style={input} maxLength={maxLength} value={form[key]} onChange={e=>change(key,e.target.value)}/></label>{key==="work"&&<DictateNote onText={text=>setForm(old=>({...old,work:[old.work.trim(),text].filter(Boolean).join("\n").slice(0,maxLength)}))}/>}</div>)}
   <button type="button" className="camera-save" disabled={!ready||!form.site.trim()||!form.work.trim()} onClick={save}>{editing?"Update diary draft":"Save diary draft"}</button>
   {editing&&<button type="button" onClick={reset}>Cancel diary edit</button>}
   {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
   <h3>Site diary drafts ({rows.length})</h3>
   <label style={field}>Filter diary site<select style={input} value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="">All sites</option>{Array.from(new Set(rows.map(r=>r.site))).sort().map(s=><option key={s}>{s}</option>)}</select></label>
   <label style={field}>Filter work date<input style={input} type="date" value={dayFilter} onChange={e=>setDayFilter(e.target.value)}/></label>
   <button type="button" disabled={!ready||!filtered.length} onClick={download}>Export diary drafts (JSON)</button>
   <button type="button" disabled={!ready||!filtered.length} onClick={report}>Printable diary draft report</button>
   {ready&&!filtered.length&&<p>No diary drafts for this selection.</p>}
   {filtered.map(r=><article key={r.id} style={{border:"1px solid var(--line)",padding:10,marginTop:10,overflowWrap:"anywhere"}}>
    <strong>{r.day} — {r.site}</strong><p>DRAFT{r.object?" · "+r.object:""}</p><p style={{whiteSpace:"pre-wrap"}}>{r.work}</p>
    {r.hours&&<p>Personal hours (self-reported): {r.hours}</p>}{r.deliveries&&<p>Deliveries: {r.deliveries}</p>}{r.delays&&<p>Delays: {r.delays}</p>}{r.next&&<p>Next: {r.next}</p>}
    <button type="button" onClick={()=>{setEditing(r);setForm({site:r.site,object:r.object,day:r.day,work:r.work,hours:r.hours,deliveries:r.deliveries,delays:r.delays,next:r.next});setError("");setMessage("");}}>Edit diary draft</button>
    <button type="button" onClick={()=>remove(r)}>Delete diary draft</button>
   </article>)}
 </section>;
}
