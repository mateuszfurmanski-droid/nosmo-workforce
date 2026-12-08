"use client";
import {useState} from "react";
import {INSPECTION_TEMPLATES,OBSERVATION_LABELS,newAnswers,formatChecklist,type TemplateKey,type ChecklistAnswer,type Observation} from "./site-inspection-checklist";

export default function InspectionChecklist({onApply}:{onApply:(text:string)=>void}){
  const [opened,setOpened]=useState(false);
  const [template,setTemplate]=useState<TemplateKey>("general");
  const [answers,setAnswers]=useState<ChecklistAnswer[]>(()=>newAnswers("general"));
  const [error,setError]=useState("");
  const field={display:"grid",gap:4,marginTop:8};
  const input={minHeight:40,width:"100%",boxSizing:"border-box" as const,padding:6,background:"var(--card)",color:"var(--ink)",border:"1px solid var(--line)",borderRadius:6};
  function reset(key:TemplateKey){setTemplate(key);setAnswers(newAnswers(key));setError("");}
  function change(index:number,patch:Partial<ChecklistAnswer>){setAnswers(old=>old.map((a,i)=>i===index?{...a,...patch}:a));setError("");}
  function apply(){try{onApply(formatChecklist(template,answers));setOpened(false);reset(template);}catch(e){setError(e instanceof Error?e.message:"Checklist could not be added.");}}
  return <section aria-label="Inspection checklist builder" style={{marginTop:10}}>
    <button type="button" aria-expanded={opened} onClick={()=>setOpened(v=>!v)}>{opened?"Hide checklist":"Build inspection checklist"}</button>
    {opened&&<div style={{border:"1px solid var(--line)",padding:10,marginTop:8}}>
      <p>Draft visual observations only. Nothing is automatically marked as passed. Use your site-specific inspection and approval procedures.</p>
      <label style={field}>Checklist template<select style={input} value={template} onChange={e=>{const next=e.target.value as TemplateKey;if(answers.every(a=>a.state==="unchecked"&&!a.note)||window.confirm("Discard the unfinished checklist and switch template?"))reset(next);}}>{Object.entries(INSPECTION_TEMPLATES).map(([k,v])=><option value={k} key={k}>{v.title}</option>)}</select></label>
      {INSPECTION_TEMPLATES[template].items.map((item,i)=><div key={template+i} style={{marginTop:10,paddingTop:8,borderTop:"1px solid var(--line)"}}>
        <label style={field}>{item}<select style={input} value={answers[i].state} onChange={e=>change(i,{state:e.target.value as Observation})}>{Object.entries(OBSERVATION_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label style={field}>{item} — note{answers[i].state==="issue"||answers[i].state==="na"?" (required)":""}<textarea style={input} rows={2} maxLength={240} value={answers[i].note} onChange={e=>change(i,{note:e.target.value})}/></label>
      </div>)}
      <p>{answers.filter(a=>a.state==="issue").length} issues observed · {answers.filter(a=>a.state==="unchecked").length} not checked</p>
      {error&&<p role="alert">{error}</p>}
      <button type="button" onClick={apply}>Append checklist to draft notes</button>
      <button type="button" onClick={()=>{if(window.confirm("Discard the unfinished checklist?")){reset(template);setOpened(false);}}}>Discard checklist</button>
    </div>}
  </section>;
}
