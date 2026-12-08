export const INSPECTION_TEMPLATES = {
  general: { title:"General work area", items:[
    "Access routes and housekeeping","Lighting and visibility","Visible trip or fall hazards","Materials and waste storage","Work area barriers / separation"
  ]},
  doors: { title:"Door installation / snagging", items:[
    "Visible frame and leaf condition","Visible gaps and alignment","Operation of hinges and hardware","Visible damage or missing components","Door identification / reference"
  ]},
  tools: { title:"Tools and equipment observations", items:[
    "Visible condition of equipment","Visible guards and accessories","Work area clearance","Identification / inspection label observed","Visible cable or battery condition"
  ]}
} as const;
export type TemplateKey = keyof typeof INSPECTION_TEMPLATES;
export const OBSERVATION_LABELS = {
  unchecked:"Not checked",observed:"No visible issue noted",issue:"Issue observed",na:"Not applicable"
} as const;
export type Observation = keyof typeof OBSERVATION_LABELS;
export type ChecklistAnswer = {state:Observation;note:string};
export const CHECKLIST_LIMIT=4000;
export function newAnswers(key:TemplateKey):ChecklistAnswer[] {
  return INSPECTION_TEMPLATES[key].items.map(()=>({state:"unchecked",note:""}));
}
export function formatChecklist(key:TemplateKey,answers:ChecklistAnswer[]):string {
  const template=INSPECTION_TEMPLATES[key];
  if(!template||answers.length!==template.items.length)throw new Error("Incomplete checklist");
  let checked=0;
  const lines=answers.map((answer,index)=>{
    if(!Object.hasOwn(OBSERVATION_LABELS,answer.state))throw new Error("Invalid observation");
    const note=answer.note.trim();
    if(note.length>240)throw new Error("Checklist notes must be at most 240 characters.");
    if((answer.state==="issue"||answer.state==="na")&&!note)throw new Error("Describe each issue or reason for not applicable.");
    if(answer.state==="observed"||answer.state==="issue")checked++;
    return (index+1)+". "+template.items[index]+": "+OBSERVATION_LABELS[answer.state]+(note?" — "+note.replace(/\s+/g," "):"");
  });
  if(!checked)throw new Error("Record at least one actual observation before adding a checklist.");
  return ["INSPECTION CHECKLIST — DRAFT / NOT VERIFIED",template.title+" (visual observations only)",...lines,"Not a certification, compliance decision or approval. Follow site procedures."].join("\n");
}
export function appendChecklist(details:string,checklist:string):string {
  const next=[details.trimEnd(),checklist].filter(Boolean).join("\n\n");
  if(next.length>CHECKLIST_LIMIT)throw new Error("Checklist exceeds the 4,000 character draft limit. Shorten notes before adding.");
  return next;
}
