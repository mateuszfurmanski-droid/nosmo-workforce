export const CERT_TYPES=["training","competency","equipment","inspection","other"] as const;
export type CertificateType=typeof CERT_TYPES[number];
export type CertificateFields={site:string;title:string;type:CertificateType;reference:string;issuer:string;holder:string;issued:string;expiry:string;notes:string};
export type CertificateDraft=CertificateFields & {id:string;status:"draft";recordedAt:string;updatedAt:string};
export const CERT_EMPTY:CertificateFields={site:"",title:"",type:"training",reference:"",issuer:"",holder:"",issued:"",expiry:"",notes:""};
export function certificateDate(value:string):boolean {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith("0000"))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
export function validateCertificate(fields:CertificateFields):string|null {
  if(!CERT_TYPES.includes(fields.type))return "Select a certificate type.";
  const limits={site:120,title:180,reference:120,issuer:120,holder:120,issued:10,expiry:10,notes:2000};
  for(const [key,limit] of Object.entries(limits)){
    const value=fields[key as keyof CertificateFields];
    if(typeof value!=="string"||value.length>limit)return "Invalid or excessively long certificate field.";
  }
  if(!fields.site.trim()||!fields.title.trim())return "Enter site and certificate title.";
  if(fields.issued&&!certificateDate(fields.issued))return "Enter a valid issue date.";
  if(fields.expiry&&!certificateDate(fields.expiry))return "Enter a valid expiry date.";
  if(fields.issued&&fields.expiry&&fields.expiry<fields.issued)return "Expiry cannot precede issue date.";
  return null;
}
export type ExpiryBucket="unknown"|"expired"|"due-soon"|"later";
export const EXPIRY_LABELS:Record<ExpiryBucket,string>={"unknown":"Expiry not recorded","expired":"Past recorded expiry","due-soon":"Recorded expiry within 30 days","later":"Recorded expiry more than 30 days away"};
export function expiryBucket(expiry:string,today:string):ExpiryBucket{
  if(!certificateDate(expiry)||!certificateDate(today))return "unknown";
  const days=(Date.parse(expiry+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000;
  return days<0?"expired":days<=30?"due-soon":"later";
}
export function parseCertificateDrafts(raw:string|null):CertificateDraft[]{
  if(raw===null)return [];
  const rows:unknown=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=="object"||row.status!=="draft"||typeof row.id!=="string"||!row.id||typeof row.recordedAt!=="string"||typeof row.updatedAt!=="string"||!Number.isFinite(Date.parse(row.recordedAt))||!Number.isFinite(Date.parse(row.updatedAt))||validateCertificate(row)))throw new Error("Invalid certificate drafts");
  if(new Set(rows.map(row=>row.id)).size!==rows.length)throw new Error("Duplicate certificate draft IDs");
  return rows as CertificateDraft[];
}
export function exportCertificateDrafts(rows:CertificateDraft[],exportedAt:string){
  return {schema:"nosmo.certificate-drafts.v1",exportedAt,records:rows.map(row=>({id:row.id,status:"draft" as const,site:row.site,title:row.title,type:row.type,reference:row.reference,issuer:row.issuer,holder:row.holder,issued:row.issued,expiry:row.expiry,notes:row.notes,recordedAt:row.recordedAt,updatedAt:row.updatedAt}))};
}
