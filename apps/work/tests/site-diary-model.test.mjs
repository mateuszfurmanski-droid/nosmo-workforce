import test from "node:test";
import assert from "node:assert/strict";
import {emptyDiary,validDiaryDay,validateDiary,parseDiary,selectDiary,exportDiary} from "../app/site-diary-model.ts";
const fields={...emptyDiary("2026-12-08","QA Site A"),object:"Door D-017",work:"Installed frame",hours:"7.50"};
const stamp="2026-12-08T08:00:00.000Z";
const row={...fields,id:"test-id",status:"draft",recordedAt:stamp,updatedAt:stamp};
test("valid diary dates and personal hours",()=>{
 assert.equal(validateDiary(fields),null);
 assert.equal(validDiaryDay("2024-02-29"),true);
 assert.equal(validDiaryDay("2026-02-29"),false);
 for(const hours of ["25","-1","Infinity","1e1","24.01","abc"])assert.notEqual(validateDiary({...fields,hours}),null,hours);
 for(const hours of ["","0","24","7.25"])assert.equal(validateDiary({...fields,hours}),null,hours);
 assert.notEqual(validateDiary({...fields,work:" "}),null);
});
test("local records reject malformed or non-draft state",()=>{
 assert.deepEqual(parseDiary(null),[]);
 assert.deepEqual(parseDiary(JSON.stringify([row])),[row]);
 for(const invalid of [[row,row],[{...row,status:"approved"}],[{...row,work:null}],[{...row,updatedAt:"invalid"}]])assert.throws(()=>parseDiary(JSON.stringify(invalid)));
 assert.throws(()=>parseDiary("{"));
});
test("filter and export preserve explicit schema and draft status",()=>{
 const other={...row,id:"second",site:"QA Site B",day:"2026-12-09"};
 assert.deepEqual(selectDiary([row,other],"QA Site A",""),[row]);
 assert.deepEqual(selectDiary([row,other],"","2026-12-09"),[other]);
 assert.deepEqual(selectDiary([row,other],"",""),[other,row]);
 const result=exportDiary([{...row,privateToken:"must-not-export"}],stamp);
 assert.equal(result.schema,"nosmo.site-diary-drafts.v1");
 assert.deepEqual(result.records,[row]);
});
