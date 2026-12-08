import assert from "node:assert/strict";
import test from "node:test";
import {newAnswers,formatChecklist,appendChecklist,INSPECTION_TEMPLATES} from "../app/site-inspection-checklist.ts";
test("all templates start unchecked and cannot produce a false completed inspection",()=>{
 for(const key of Object.keys(INSPECTION_TEMPLATES)){
   const a=newAnswers(key);
   assert.ok(a.every(x=>x.state==="unchecked"));
   assert.throws(()=>formatChecklist(key,a),/actual observation/);
 }
});
test("issue and not applicable require notes",()=>{
 const a=newAnswers("doors");a[0]={state:"issue",note:" "};
 assert.throws(()=>formatChecklist("doors",a),/Describe each issue/);
 a[0].note="Damaged frame";
 a[1]={state:"na",note:""};
 assert.throws(()=>formatChecklist("doors",a),/reason for not applicable/);
 a[1].note="Leaf not yet fitted";
 const text=formatChecklist("doors",a);
 assert.match(text,/DRAFT \/ NOT VERIFIED/);
 assert.match(text,/Issue observed — Damaged frame/);
 assert.match(text,/Not applicable — Leaf not yet fitted/);
 assert.match(text,/Not checked/);
 assert.match(text,/Not a certification/);
});
test("append preserves existing notes and rejects oversized drafts",()=>{
 const a=newAnswers("general");a[0]={state:"observed",note:""};
 const text=formatChecklist("general",a);
 assert.ok(appendChecklist("Existing notes",text).startsWith("Existing notes\n\n"));
 assert.throws(()=>appendChecklist("a".repeat(4000),text),/4,000/);
 assert.throws(()=>formatChecklist("general",a.slice(1)),/Incomplete/);
});
