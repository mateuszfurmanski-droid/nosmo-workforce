"use client";
import { useEffect, useRef, useState } from "react";

type Kind = "inspection" | "near-miss" | "toolbox-talk" | "rams-review";
type Status = "draft";
type SafetyRecord = { id:string; site:string; kind:Kind; title:string; details:string; action:string; owner:string; status:Status; recordedAt:string; };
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
function download(rows:SafetyRecord[]) {
  const url=URL.createObjectURL(new Blob([JSON.stringify({schema:"nosmo.safety-drafts.v1",records:rows},null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="nosmo-safety-drafts.json";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export default function SiteSafety() {
  const [site,setSite]=useState("");
  const [kind,setKind]=useState<Kind>("inspection");
  const [title,setTitle]=useState("");
  const [details,setDetails]=useState("");
  const [action,setAction]=useState("");
  const [owner,setOwner]=useState("");
  const [rows,setRows]=useState<SafetyRecord[]>([]);
  const [ready,setReady]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const busy=useRef(false);
  useEffect(()=>{try{setRows(readRecords());setReady(true);}catch{setError("Safety records could not be loaded. Existing data has not been overwritten.");}},[]);
  function save(){
    if(!ready || busy.current || !site.trim() || !title.trim() || !details.trim())return;
    busy.current=true;setError("");setMessage("");
    try{
      const record:SafetyRecord={id:crypto.randomUUID(),site:site.trim(),kind,title:title.trim(),details:details.trim(),action:action.trim(),owner:owner.trim(),status:"draft",recordedAt:new Date().toISOString()};
      const next=[record,...readRecords()];writeRecords(next);setRows(next);setTitle("");setDetails("");setAction("");setOwner("");setMessage("Draft saved locally. No one has been notified.");
    }catch{setError("Draft could not be saved. Try again or retain your notes elsewhere.");}
    finally{busy.current=false;}
  }
  const field={display:"grid",gap:4,marginTop:10};
  const input={width:"100%",boxSizing:"border-box" as const,minHeight:40,padding:8,border:"1px solid var(--line)",borderRadius:6,background:"var(--card)",color:"var(--ink)"};
  return <section aria-label="Site Safety draft register">
    <p>Local drafts only. These records are not approved RAMS, signed training records, formal incident reports or proof of compliance. Follow your site reporting and emergency procedures; do not wait for this app.</p>
    <label style={field}>Site / project<input style={input} maxLength={120} value={site} onChange={e=>setSite(e.target.value)}/></label>
    <label style={field}>Record type<select style={input} value={kind} onChange={e=>setKind(e.target.value as Kind)}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label style={field}>Title / reference<input style={input} maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label style={field}>{kind==="rams-review"?"Document version, hazards and controls to review":kind==="toolbox-talk"?"Topic and attendance notes (not signatures)":kind==="near-miss"?"What happened, immediate response and who was informed":"Observation / defect / condition"}<textarea style={input} rows={4} maxLength={4000} value={details} onChange={e=>setDetails(e.target.value)}/></label>
    <label style={field}>Follow-up action (optional)<textarea style={input} rows={2} maxLength={1500} value={action} onChange={e=>setAction(e.target.value)}/></label>
    <label style={field}>Proposed responsible role (optional)<input style={input} maxLength={120} value={owner} onChange={e=>setOwner(e.target.value)}/></label>
    <button type="button" className="camera-save" disabled={!ready||!site.trim()||!title.trim()||!details.trim()} onClick={save}>Save local draft</button>
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
    <h3>Saved safety drafts ({rows.length})</h3>
    <button type="button" disabled={!rows.length} onClick={()=>download(rows)}>Export drafts (JSON)</button>
    {rows.map(row=><article key={row.id} style={{border:"1px solid var(--line)",padding:10,marginTop:10,overflowWrap:"anywhere"}}>
      <strong>{row.title}</strong><p>{labels[row.kind]} · {row.site} · DRAFT</p><p>{new Date(row.recordedAt).toLocaleString()}</p><p>{row.details}</p>{row.action&&<p>Follow-up: {row.action}</p>}{row.owner&&<p>Proposed owner: {row.owner}</p>}
    </article>)}
  </section>;
}
