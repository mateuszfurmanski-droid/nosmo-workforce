"use client";
import { useEffect, useRef, useState } from "react";
import {downloadSiteReport,renderSiteReport,type ReportItem} from "./site-report";
import InspectionChecklist from "./site-inspection-checklist-ui";
import SiteCertificates from "./site-certificates";
import {appendChecklist} from "./site-inspection-checklist";
import {ACTION_EMPTY,actionBucket,localDay,validateAction,type ActionTracking,type ActionState} from "./site-safety-actions";

type Kind = "inspection" | "near-miss" | "toolbox-talk" | "rams-review";
type Status = "draft";
type SafetyRecord = { id:string; site:string; kind:Kind; title:string; details:string; action:string; owner:string; status:Status; recordedAt:string; updatedAt?:string; tracking?:ActionTracking; };
const labels: Record<Kind,string> = {"inspection":"Inspection / snag","near-miss":"Near miss / incident","toolbox-talk":"Toolbox Talk record","rams-review":"RAMS review record"};
const KEY = "nosmo-local-safety-records-v1";
function readRecords(): SafetyRecord[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data) || data.some(r=>!r || typeof r.id !== "string" || typeof r.site !== "string" || typeof r.title !== "string" || !Object.hasOwn(labels,r.kind))) throw new Error("Invalid safety records");
  return data as SafetyRecord[];
}
function writeRecords(rows: SafetyRecord[]) { localStorage.setItem(KEY,JSON.stringify(rows)); }
function download(rows:SafetyRecord[],full=false) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(full?{schema:"nosmo.safety-drafts.v2",records:rows}:{schema:"nosmo.safety-drafts.v1",records:rows.map(({tracking,...row})=>row)},null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=full?"nosmo-safety-drafts-v2.json":"nosmo-safety-drafts.json";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function SiteSafety() {
  const [site,setSite]=useState("");
  const [certificatesOpen,setCertificatesOpen]=useState(false);
  const [kind,setKind]=useState<Kind>("inspection");
  const [title,setTitle]=useState("");
  const [details,setDetails]=useState("");
  const [action,setAction]=useState("");
  const [owner,setOwner]=useState("");
  const [tracking,setTracking]=useState<ActionTracking>(ACTION_EMPTY);
  const [actionFilter,setActionFilter]=useState("");
  const today=localDay(new Date());
  const [rows,setRows]=useState<SafetyRecord[]>([]);
  const [ready,setReady]=useState(false);
  const [filter,setFilter]=useState("");
  const [editing,setEditing]=useState<string|null>(null);
  const [formRevision,setFormRevision]=useState(0);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const busy=useRef(false);
  useEffect(()=>{try{setRows(readRecords());setReady(true);}catch{setError("Safety records could not be loaded. Existing data has not been overwritten.");}},[]);
  function save(){
    if(!ready || busy.current || !site.trim() || !title.trim() || !details.trim())return;
    const invalid=validateAction(action,tracking);if(invalid){setError(invalid);setMessage("");return;}
    busy.current=true;setError("");setMessage("");
    try{
      const existing=readRecords();const previous=existing.find(row=>row.id===editing);
      if(editing&&!previous)throw new Error("Draft no longer exists");
      const stamp=new Date().toISOString();
      const record:SafetyRecord={id:previous?.id??crypto.randomUUID(),site:site.trim(),kind,title:title.trim(),details:details.trim(),action:action.trim(),owner:owner.trim(),status:"draft",recordedAt:previous?.recordedAt??stamp,updatedAt:stamp,tracking:{...tracking,completionNote:tracking.state==="reported-done"?tracking.completionNote.trim():""}};
      const next=[record,...existing.filter(row=>row.id!==record.id)];writeRecords(next);setRows(next);setEditing(null);setFormRevision(v=>v+1);setTitle("");setDetails("");setAction("");setOwner("");setTracking(ACTION_EMPTY);setMessage("Draft saved locally. No one has been notified.");
    }catch{setError("Draft could not be saved. Try again or retain your notes elsewhere.");}
    finally{busy.current=false;}
  }
  function cancelEdit(){setEditing(null);setFormRevision(v=>v+1);setTitle("");setDetails("");setAction("");setOwner("");setTracking(ACTION_EMPTY);}
  function edit(row:SafetyRecord){setEditing(row.id);setFormRevision(v=>v+1);setSite(row.site);setKind(row.kind);setTitle(row.title);setDetails(row.details);setAction(row.action);setOwner(row.owner);setTracking(row.tracking??ACTION_EMPTY);setMessage("");setError("");}
  function remove(id:string){if(!ready||!window.confirm("Delete this local safety draft permanently?"))return;try{const next=readRecords().filter(row=>row.id!==id);writeRecords(next);setRows(next);if(editing===id)cancelEdit();setMessage("Local draft deleted.");setError("");}catch{setError("Draft could not be deleted.");}}
  const bucket=(row:SafetyRecord)=>actionBucket(row.action,row.tracking??ACTION_EMPTY,today);
  const scoped=rows.filter(row=>!filter||row.site===filter);
  const filtered=scoped.filter(row=>!actionFilter||bucket(row)===actionFilter);
  function exportReport(){const items:ReportItem[]=filtered.map(row=>({heading:row.title,fields:[["Status","DRAFT — NOT APPROVED"],["Type",labels[row.kind]],["Site",row.site],["Recorded",row.recordedAt],["Last edited",row.updatedAt??row.recordedAt],["Details",row.details],["Follow-up",row.action||"Not specified"],["Proposed responsible role",row.owner||"Not specified"],["Action state",bucket(row)==="reported-done"?"Reported done — not verified":bucket(row)],["Target date",row.tracking?.dueDate||"Not specified"],["Reported completion note",row.tracking?.completionNote||"None"],["Record ID",row.id]]}));downloadSiteReport(renderSiteReport("Site Safety drafts","Unapproved working notes. Not formal incident reports, signed training records, approved RAMS or proof of compliance.",items,new Date().toISOString()),"nosmo-safety-drafts.html");}
  const field={display:"grid",gap:4,marginTop:10};
  const input={width:"100%",boxSizing:"border-box" as const,minHeight:40,padding:8,border:"1px solid var(--line)",borderRadius:6,background:"var(--card)",color:"var(--ink)"};
  return <section aria-label="Site Safety draft register">
    <p>Local drafts only. These records are not approved RAMS, signed training records, formal incident reports or proof of compliance. Follow your site reporting and emergency procedures; do not wait for this app.</p>
    <label style={field}>Site / project<input style={input} maxLength={120} value={site} onChange={e=>setSite(e.target.value)}/></label>
    <label style={field}>Record type<select style={input} value={kind} onChange={e=>setKind(e.target.value as Kind)}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label style={field}>Title / reference<input style={input} maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label style={field}>{kind==="rams-review"?"Document version, hazards and controls to review":kind==="toolbox-talk"?"Topic and attendance notes (not signatures)":kind==="near-miss"?"What happened, immediate response and who was informed":"Observation / defect / condition"}<textarea style={input} rows={4} maxLength={4000} value={details} onChange={e=>setDetails(e.target.value)}/></label>
    {kind==="inspection"&&<InspectionChecklist key={formRevision} onApply={text=>{const next=appendChecklist(details,text);setDetails(next);setMessage("Checklist appended to notes. Save the local draft to retain it.");setError("");}}/>}
    <label style={field}>Follow-up action (optional)<textarea style={input} rows={2} maxLength={1500} value={action} onChange={e=>{setAction(e.target.value);if(!e.target.value.trim())setTracking(ACTION_EMPTY);}}/></label>
    <label style={field}>Proposed responsible role (optional)<input style={input} maxLength={120} value={owner} onChange={e=>setOwner(e.target.value)}/></label>
    {action.trim()&&<fieldset style={{marginTop:12,border:"1px solid var(--line)",padding:10}}><legend>Corrective action (draft)</legend>
      <label style={field}>Target date<input type="date" style={input} value={tracking.dueDate} onChange={e=>setTracking(old=>({...old,dueDate:e.target.value}))}/></label>
      <label style={field}>Action progress<select style={input} value={tracking.state} onChange={e=>setTracking(old=>({...old,state:e.target.value as ActionState,completionNote:e.target.value==="open"?"":old.completionNote}))}><option value="open">Open / pending</option><option value="reported-done">Reported done — not verified</option></select></label>
      {tracking.state==="reported-done"&&<label style={field}>What was done? (required)<textarea style={input} rows={2} maxLength={1000} value={tracking.completionNote} onChange={e=>setTracking(old=>({...old,completionNote:e.target.value}))}/></label>}
      <small>Local follow-up only; no assignment or notification is sent. Reported completion does not close or approve an inspection.</small>
    </fieldset>}
    <button type="button" className="camera-save" disabled={!ready||!site.trim()||!title.trim()||!details.trim()} onClick={save}>{editing?"Update local draft":"Save local draft"}</button>
    {editing&&<button type="button" onClick={cancelEdit}>Cancel edit</button>}
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
    <h3>Saved safety drafts ({rows.length})</h3>
    <label style={field}>Filter by site<select style={input} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All sites</option>{Array.from(new Set(rows.map(row=>row.site))).sort().map(name=><option key={name}>{name}</option>)}</select></label>
    <p>Open: {scoped.filter(row=>bucket(row)==="open").length} · Overdue: {scoped.filter(row=>bucket(row)==="overdue").length} · Reported done (unverified): {scoped.filter(row=>bucket(row)==="reported-done").length}</p>
    <label style={field}>Filter by action progress<select style={input} value={actionFilter} onChange={e=>setActionFilter(e.target.value)}><option value="">All drafts</option><option value="open">Open / pending</option><option value="overdue">Overdue</option><option value="reported-done">Reported done — not verified</option><option value="none">No action</option></select></label>
    <button type="button" disabled={!filtered.length} onClick={()=>download(filtered)}>Export drafts (JSON v1, Nexus preview)</button>
    <button type="button" disabled={!filtered.length} onClick={()=>download(filtered,true)}>Export full drafts with action progress (JSON v2)</button>
    <small>Use v2 to retain target dates and progress; v2 import requires the updated Nexus preview. Checklist notes are included in both formats.</small>
    <button type="button" disabled={!filtered.length} onClick={exportReport}>Printable safety report / Save as PDF</button>
    {filtered.map(row=><article key={row.id} style={{border:"1px solid var(--line)",padding:10,marginTop:10,overflowWrap:"anywhere"}}>
      <strong>{row.title}</strong><p>{labels[row.kind]} · {row.site} · DRAFT</p><p>{new Date(row.recordedAt).toLocaleString()}</p><p>{row.details}</p>{row.action&&<p>Follow-up: {row.action}</p>}{row.owner&&<p>Proposed owner: {row.owner}</p>}{row.action&&<p>Action: {bucket(row)==="reported-done"?"Reported done — not verified":bucket(row)}{row.tracking?.dueDate?" · Target "+row.tracking.dueDate:""}</p>}{row.tracking?.completionNote&&<p>Reported completion: {row.tracking.completionNote}</p>}
      <button type="button" onClick={()=>edit(row)}>Edit draft</button> <button type="button" onClick={()=>remove(row.id)}>Delete draft</button>
    </article>)}
    <details style={{marginTop:16,border:"1px solid var(--line)",padding:10}} onToggle={e=>{if(e.currentTarget.open)setCertificatesOpen(true);}}>
      <summary>Certificate register (draft metadata)</summary>
      {certificatesOpen&&<SiteCertificates/>}
    </details>
  </section>;
}
