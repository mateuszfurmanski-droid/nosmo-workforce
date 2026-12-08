import assert from "node:assert/strict";
import test from "node:test";
import {CERT_EMPTY,certificateDate,validateCertificate,expiryBucket,parseCertificateDrafts,exportCertificateDrafts} from "../app/site-certificate-model.ts";

const fields={...CERT_EMPTY,site:"QA Site",title:"Training record"};
const stamp="2026-12-08T12:00:00.000Z";
const row={...fields,id:"draft-a",status:"draft",recordedAt:stamp,updatedAt:stamp};
test("strict calendar date validation, including leap years",()=>{
 assert.equal(certificateDate("2024-02-29"),true);
 for(const date of ["2026-02-29","2026-04-31","2026-13-01","0000-01-01","2026-2-01",""])assert.equal(certificateDate(date),false);
});
test("recorded expiry buckets include today and exact 30-day boundary",()=>{
 assert.equal(expiryBucket("","2026-12-08"),"unknown");
 assert.equal(expiryBucket("2026-12-07","2026-12-08"),"expired");
 assert.equal(expiryBucket("2026-12-08","2026-12-08"),"due-soon");
 assert.equal(expiryBucket("2027-01-07","2026-12-08"),"due-soon");
 assert.equal(expiryBucket("2027-01-08","2026-12-08"),"later");
 assert.equal(expiryBucket("2026-02-30","2026-12-08"),"unknown");
});
test("missing title, invalid chronology, invalid type and excessive notes are rejected",()=>{
 assert.equal(validateCertificate(fields),null);
 assert.ok(validateCertificate({...fields,title:" "}));
 assert.ok(validateCertificate({...fields,issued:"2026-12-08",expiry:"2026-12-07"}));
 assert.ok(validateCertificate({...fields,type:"approved"}));
 assert.ok(validateCertificate({...fields,notes:"x".repeat(2001)}));
});
test("storage rejects corrupt records instead of overwriting them",()=>{
 assert.deepEqual(parseCertificateDrafts(null),[]);
 assert.deepEqual(parseCertificateDrafts(JSON.stringify([row])),[row]);
 for(const raw of ["not json","{}",JSON.stringify([row,row]),JSON.stringify([{...row,status:"approved"}]),JSON.stringify([{...row,expiry:null}])])assert.throws(()=>parseCertificateDrafts(raw));
});
test("versioned export remains a draft, never a certification or approval",()=>{
 const result=exportCertificateDrafts([{...row,verified:true}],stamp);
 assert.equal(result.schema,"nosmo.certificate-drafts.v1");
 assert.equal(result.records[0].status,"draft");
 assert.equal(Object.hasOwn(result.records[0],"verified"),false);
 assert.deepEqual(result.records,[row]);
});
