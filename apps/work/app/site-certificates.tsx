"use client";
import {useEffect,useState} from "react";
import {CERT_EMPTY,CERT_TYPES,EXPIRY_LABELS,expiryBucket,validateCertificate,parseCertificateDrafts,exportCertificateDrafts,type CertificateDraft,type CertificateFields,type CertificateType,type ExpiryBucket} from "./site-certificate-model";
import {localDay} from "./site-safety-actions";
import {downloadSiteReport,renderSiteReport,type ReportItem} from "./site-report";

const KEY="nosmo-local-certificate-drafts-v1";
const read=()=>parseCertificateDrafts(localStorage.getItem(KEY));
const field={display:"grid",gap:4,marginTop:10};
const input={width:"100%",boxSizing:"border-box" as const,minHeight:40,padding:8,border:"1px solid var(--line)",borderRadius:6,background:"var(--card)",color:"var(--ink)"};
const warning="Unverified draft metadata only. Recorded dates do not establish authenticity, competency, authorisation or compliance. Check the original document and issuer before relying on it.";
export default function SiteCertificates(){
 const [rows,setRows]=useState<CertificateDraft[]>([]);
 const [form,setForm]=useState<CertificateFields>(CERT_EMPTY);
 const [editing,setEditing]=useState<CertificateDraft|null>(null);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [siteFilter,setSiteFilter]=useState("");
 const [expiryFilter,setExpiryFilter]=useState("");
 const today=localDay(new Date());
 useEffect(()=>{try{setRows(read());setReady(true);}catch{setError("Certificate drafts could not be loaded; existing data has not been overwritten.");}},[]);
 function change<K extends keyof CertificateFields>(key:K,value:CertificateFields[K]){setForm(old=>({...old,[key]:value}));}
 function reset(){setForm(old=>({...CERT_EMPTY,site:old.site}));setEditing(null);}
 function save(){
   if(!ready)return;
   setMessage("");const issue=validateCertificate(form);if(issue){setError(issue);return;}
   try{
     const existing=read(),prior=existing.find(row=>row.id===editing?.id);
     if(editing&&(!prior||prior.updatedAt!==editing.updatedAt))throw new Error("Draft changed");
     const stamp=new Date().toISOString();
     const clean=Object.fromEntries(Object.entries(form).map(([k,v])=>[k,v.trim()])) as CertificateFields;
     const record:CertificateDraft={...clean,id:prior?.id??crypto.randomUUID(),status:"draft",recordedAt:prior?.recordedAt??stamp,updatedAt:stamp};
     const next=[record,...existing.filter(row=>row.id!==record.id)];
     localStorage.setItem(KEY,JSON.stringify(next));setRows(next);reset();setError("");setMessage("Certificate draft saved locally — unverified.");
   }catch{setError("Certificate draft not saved. Reload if another tab changed it, or retain your notes separately.");}
 }
 function remove(row:CertificateDraft){
   if(!ready||!window.confirm("Delete this local certificate draft?"))return;
   try{
     const existing=read(),prior=existing.find(r=>r.id===row.id);
     if(!prior||prior.updatedAt!==row.updatedAt)throw new Error("Draft changed");
     const next=existing.filter(r=>r.id!==row.id);localStorage.setItem(KEY,JSON.stringify(next));setRows(next);if(editing?.id===row.id)reset();setError("");setMessage("Local certificate draft deleted.");
   }catch{setError("Certificate draft not deleted. Reload to check the latest records.");}
 }
 const scoped=rows.filter(row=>!siteFilter||row.site===siteFilter);
 const filtered=scoped.filter(row=>!expiryFilter||expiryBucket(row.expiry,today)===expiryFilter);
 function download(){
   const url=URL.createObjectURL(new Blob([JSON.stringify(exportCertificateDrafts(filtered,new Date().toISOString()),null,2)],{type:"application/json"}));
   const a=document.createElement("a");a.href=url;a.download="nosmo-certificate-drafts-v1.json";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function report(){
   const items:ReportItem[]=filtered.map(row=>({heading:row.title,fields:[["Status","DRAFT — UNVERIFIED"],["Site",row.site],["Type",row.type],["Reference",row.reference||"Not recorded"],["Issuer",row.issuer||"Not recorded"],["Holder / equipment / role",row.holder||"Not recorded"],["Recorded issue date",row.issued||"Not recorded"],["Recorded expiry date",row.expiry||"Not recorded"],["Date indicator",EXPIRY_LABELS[expiryBucket(row.expiry,today)]],["Notes",row.notes||"None"],["Record ID",row.id]]}));
   downloadSiteReport(renderSiteReport("Certificate draft register",warning+" Date indicators as of "+today+".",items,new Date().toISOString()),"nosmo-certificate-drafts.html");
 }
 const textFields=[["site","Site / project",120],["title","Certificate title",180],["reference","Document reference (optional)",120],["issuer","Issuer (optional)",120],["holder","Holder role / equipment reference (optional)",120]] as const;
 return <section aria-label="Certificate draft register" style={{marginTop:12}}>
   <p>{warning}</p><small>Local metadata only. No document upload, issuer check, automatic alert or cloud sync. Avoid unnecessary personal data.</small>
   {textFields.map(([key,label,maxLength])=><label style={field} key={key}>{label}<input style={input} maxLength={maxLength} value={form[key]} onChange={e=>change(key,e.target.value)}/></label>)}
   <label style={field}>Certificate type<select style={input} value={form.type} onChange={e=>change("type",e.target.value as CertificateType)}>{CERT_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>
   <label style={field}>Recorded issue date (optional)<input style={input} type="date" value={form.issued} onChange={e=>change("issued",e.target.value)}/></label>
   <label style={field}>Recorded expiry date (optional)<input style={input} type="date" value={form.expiry} onChange={e=>change("expiry",e.target.value)}/></label>
   <label style={field}>Notes<textarea style={input} maxLength={2000} value={form.notes} onChange={e=>change("notes",e.target.value)}/></label>
   <button type="button" disabled={!ready||!form.site.trim()||!form.title.trim()} onClick={save}>{editing?"Update certificate draft":"Save certificate draft"}</button>
   {editing&&<button type="button" onClick={reset}>Cancel certificate edit</button>}
   {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
   <h4>Certificate drafts ({rows.length})</h4>
   <label style={field}>Filter certificate site<select style={input} value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}><option value="">All sites</option>{Array.from(new Set(rows.map(row=>row.site))).sort().map(s=><option key={s}>{s}</option>)}</select></label>
   <p>Past expiry: {scoped.filter(r=>expiryBucket(r.expiry,today)==="expired").length} · Within 30 days: {scoped.filter(r=>expiryBucket(r.expiry,today)==="due-soon").length} · Unknown: {scoped.filter(r=>expiryBucket(r.expiry,today)==="unknown").length}</p>
   <label style={field}>Filter recorded expiry<select style={input} value={expiryFilter} onChange={e=>setExpiryFilter(e.target.value)}><option value="">All dates</option>{Object.entries(EXPIRY_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <button type="button" disabled={!ready||!filtered.length} onClick={download}>Export certificate drafts (JSON)</button>
   <button type="button" disabled={!ready||!filtered.length} onClick={report}>Printable certificate draft report</button>
   {filtered.map(row=><article key={row.id} style={{border:"1px solid var(--line)",padding:10,marginTop:10,overflowWrap:"anywhere"}}>
    <strong>{row.title}</strong><p>{row.site} · {row.type} · DRAFT — UNVERIFIED</p>
    <p>{EXPIRY_LABELS[expiryBucket(row.expiry,today) as ExpiryBucket]}{row.expiry?" ("+row.expiry+")":""}</p>
    {row.reference&&<p>Reference: {row.reference}</p>}{row.issuer&&<p>Issuer: {row.issuer}</p>}{row.holder&&<p>Holder / equipment: {row.holder}</p>}{row.notes&&<p>{row.notes}</p>}
    <button type="button" onClick={()=>{setEditing(row);setForm({site:row.site,title:row.title,type:row.type,reference:row.reference,issuer:row.issuer,holder:row.holder,issued:row.issued,expiry:row.expiry,notes:row.notes});setError("");setMessage("");}}>Edit certificate draft</button>
    <button type="button" onClick={()=>remove(row)}>Delete certificate draft</button>
   </article>)}
 </section>;
}
