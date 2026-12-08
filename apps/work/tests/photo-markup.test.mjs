import assert from "node:assert/strict";
import test from "node:test";
import {normalizedPoint,paintMark} from "../app/photo-markup.ts";
test("annotations retain normalized coordinates across display sizes",()=>{
 assert.deepEqual(normalizedPoint(50,100,100,200),{x:.5,y:.5});
 assert.deepEqual(normalizedPoint(200,400,400,800),{x:.5,y:.5});
 assert.deepEqual(normalizedPoint(-5,205,100,200),{x:0,y:1});
 assert.throws(()=>normalizedPoint(0,0,0,100));
});
test("rectangle geometry handles reverse drag",()=>{
 const calls=[];
 const ctx={save(){},restore(){},beginPath(){},stroke(){},rect(...args){calls.push(args);}};
 paintMark(ctx,{kind:"rectangle",start:{x:.75,y:.75},end:{x:.25,y:.25},color:"#ff3030"},400,200);
 assert.deepEqual(calls,[[100,50,200,100]]);
});
test("arrow draws shaft and head, restores canvas state",()=>{
 const calls=[];
 const ctx={save(){calls.push("save")},restore(){calls.push("restore")},beginPath(){},stroke(){},moveTo(...a){calls.push(a)},lineTo(...a){calls.push(a)}};
 paintMark(ctx,{kind:"arrow",start:{x:.25,y:.5},end:{x:.75,y:.5},color:"#ff3030"},400,200);
 assert.deepEqual(calls.slice(0,3),["save",[100,100],[300,100]]);
 assert.equal(calls.length,7);
 assert.equal(calls.at(-1),"restore");
});
