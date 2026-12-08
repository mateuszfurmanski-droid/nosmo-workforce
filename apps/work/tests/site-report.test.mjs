import assert from "node:assert/strict";
import test from "node:test";
import {renderSiteReport} from "../app/site-report.ts";
test("report preserves Unicode and escapes all user text",()=>{
 const html=renderSiteReport("Site <script>","Notice",[{heading:"Drzwi Łódź",fields:[["Notes","<img src=x onerror=alert(1)> & \"test\""]]}],"2026-12-07");
 assert.ok(html.includes("Drzwi Łódź"));
 assert.ok(html.includes("&lt;script&gt;"));
 assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
 assert.ok(!html.includes("<script>"));
 assert.ok(!html.includes("<img src=x"));
});
test("report embeds only validated JPEG data previews",()=>{
 const html=renderSiteReport("Photos","Preview",[{heading:"Valid",fields:[],image:"data:image/jpeg;base64,AAAA"},{heading:"Invalid",fields:[],image:'x" onerror="alert(1)'}],"2026-12-07");
 assert.equal((html.match(/<img src=/g)||[]).length,1);
 assert.ok(html.includes("data:image/jpeg;base64,AAAA"));
 assert.ok(!html.includes("onerror="));
});
