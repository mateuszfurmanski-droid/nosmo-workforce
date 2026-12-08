export type DiaryFields={site:string;object:string;day:string;work:string;hours:string;deliveries:string;delays:string;next:string};
export type DiaryDraft=DiaryFields & {id:string;status:"draft";recordedAt:string;updatedAt:string};
export function emptyDiary(day:string,site=""):DiaryFields{return {site,object:"",day,work:"",hours:"",deliveries:"",delays:"",next:""};}
export function validDiaryDay(value:string):boolean{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith("0000"))return false;
 const d=new Date(value+"T00:00:00Z");
 return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===value;
}
export function validateDiary(fields:DiaryFields):string|null{
 const limits={site:120,object:120,day:10,work:4000,hours:5,deliveries:2000,delays:2000,next:2000};
 for(const [key,max] of Object.entries(limits)){const v=fields[key as keyof DiaryFields];if(typeof v!=="string"||v.length>max)return "Invalid or excessively long diary field.";}
 if(!fields.site.trim()||!fields.work.trim())return "Enter site and work description.";
 if(!validDiaryDay(fields.day))return "Enter a valid diary date.";
 if(fields.hours.trim()&&(!/^\d{1,2}(\.\d{1,2})?$/.test(fields.hours.trim())||Number(fields.hours)>24))return "Enter personal hours between 0 and 24, or leave blank.";
 return null;
}
export function parseDiary(raw:string|null):DiaryDraft[]{
 if(raw===null)return [];
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=="object"||r.status!=="draft"||typeof r.id!=="string"||!r.id||typeof r.recordedAt!=="string"||typeof r.updatedAt!=="string"||!Number.isFinite(Date.parse(r.recordedAt))||!Number.isFinite(Date.parse(r.updatedAt))||validateDiary(r)))throw Error("Invalid diary drafts");
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Duplicate diary IDs");
 return rows;
}
export function selectDiary(rows:DiaryDraft[],site:string,day:string){
 return rows.filter(r=>(!site||r.site===site)&&(!day||r.day===day)).sort((a,b)=>b.day.localeCompare(a.day)||b.updatedAt.localeCompare(a.updatedAt));
}
export function exportDiary(rows:DiaryDraft[],exportedAt:string){
 return {schema:"nosmo.site-diary-drafts.v1",exportedAt,records:rows.map(r=>({id:r.id,status:"draft" as const,site:r.site,object:r.object,day:r.day,work:r.work,hours:r.hours,deliveries:r.deliveries,delays:r.delays,next:r.next,recordedAt:r.recordedAt,updatedAt:r.updatedAt}))};
}
