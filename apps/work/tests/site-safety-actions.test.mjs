import test from "node:test";
import assert from "node:assert/strict";
import {ACTION_EMPTY,isCalendarDate,validateAction,actionBucket,localDay} from "../app/site-safety-actions.ts";
test("calendar dates reject rollover and accept leap day",()=>{
 assert.equal(isCalendarDate("2026-02-29"),false);
 assert.equal(isCalendarDate("2028-02-29"),true);
 assert.equal(isCalendarDate("2026-12-32"),false);
 assert.equal(isCalendarDate("2026-2-01"),false);
 assert.equal(localDay(new Date(2026,11,8,23,59)), "2026-12-08");
});
test("completion cannot be recorded without action and supporting note",()=>{
 assert.equal(validateAction("",ACTION_EMPTY),null);
 assert.ok(validateAction("",{...ACTION_EMPTY,dueDate:"2026-12-08"}));
 assert.ok(validateAction("Fix snag",{...ACTION_EMPTY,state:"reported-done"}));
 assert.equal(validateAction("Fix snag",{...ACTION_EMPTY,state:"reported-done",completionNote:"Replaced bracket"}),null);
});
test("overdue is based on local calendar day, not approval",()=>{
 assert.equal(actionBucket("",ACTION_EMPTY,"2026-12-08"),"none");
 assert.equal(actionBucket("Fix snag",{...ACTION_EMPTY,dueDate:"2026-12-07"},"2026-12-08"),"overdue");
 assert.equal(actionBucket("Fix snag",{...ACTION_EMPTY,dueDate:"2026-12-08"},"2026-12-08"),"open");
 assert.equal(actionBucket("Fix snag",{...ACTION_EMPTY,dueDate:"2026-12-07",state:"reported-done",completionNote:"Replaced bracket"},"2026-12-08"),"reported-done");
});
