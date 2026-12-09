import test from "node:test";
import assert from "node:assert/strict";
import {projectForViewer, cleanLayout, visibleCards, moveCard, toggleCard, cycleSpan, needsAttention, evaluateRules} from "../src/model.mjs";
import {fixtureModules, demoRules} from "../src/fixtures.mjs";
const now = new Date("2026-11-02T12:00:00Z");
const a = projectForViewer(fixtureModules,"designer-one",now);
test("unauthorized subject gets no modules",()=>assert.deepEqual(projectForViewer(fixtureModules,"unknown",now),[]));
test("viewer separation enforced before projection",()=>{
  const b=projectForViewer(fixtureModules,"designer-two",now);
  assert.equal(b.some(m=>m.id==="notes"),false);
  assert.equal(a.some(m=>m.id==="notes"),true);
});
test("denied fields never leave mock projection",()=>{
  const malicious=[{id:"x",title:"Safe",allowedViewers:["designer-one"],secret:"never",rawSourceUrl:"bad",description:"private"}];
  const projected=projectForViewer(malicious,"designer-one",now);
  assert.equal(JSON.stringify(projected).includes("never"),false);
  assert.equal(JSON.stringify(projected).includes("private"),false);
});
test("expiry withholds action details",()=>{
  const inventory=a.find(x=>x.id==="inventory");
  assert.equal(inventory.status,"stale");
  assert.equal(inventory.nextAction,"");
  assert.equal(inventory.dueAt,null);
});
test("malformed expiry withholds actions instead of preserving a verified record",()=>{
  for (const validUntil of ["", "not-a-timestamp"]) {
    const record={id:"x",title:"Demo",allowedViewers:["designer-one"],summary:"Synthetic summary",nextAction:"Synthetic action",status:"verified",dueAt:now.toISOString(),validUntil};
    const [projected]=projectForViewer([record],"designer-one",now);
    assert.equal(projected.status,"stale");
    assert.equal(projected.summary,"Source expired; verification required.");
    assert.equal(projected.nextAction,"");
    assert.equal(projected.dueAt,null);
    assert.equal(record.status,"verified");
  }
});
test("an invalid projection time cannot bypass expiry",()=>{
  const record={id:"x",title:"Demo",allowedViewers:["designer-one"],nextAction:"Synthetic action",status:"verified",validUntil:now.toISOString()};
  for (const invalidNow of ["not-a-timestamp", new Date(NaN)]) {
    assert.deepEqual(projectForViewer([record],"designer-one",invalidNow),[]);
  }
});
test("expiry is exclusive and omitted expiry preserves the existing optional contract",()=>{
  const record={id:"x",title:"Demo",allowedViewers:["designer-one"],nextAction:"Synthetic action",status:"verified"};
  for (const delta of [-1,0,1]) {
    const [projected]=projectForViewer([{...record,validUntil:new Date(Number(now)+delta).toISOString()}],"designer-one",now);
    assert.equal(projected.status,delta>0?"verified":"stale");
    assert.equal(projected.nextAction,delta>0?"Synthetic action":"");
  }
  for (const validUntil of [undefined,null]) {
    assert.equal(projectForViewer([{...record,validUntil}],"designer-one",now)[0].status,"verified");
  }
});
test("revocation removes records",()=>assert.equal(projectForViewer([{id:"z",title:"Z",allowedViewers:["designer-one"],revoked:true}],"designer-one",now).length,0));
test("layout normalizes unknown ids, invalid modes, and invalid spans",()=>{
  const l=cleanLayout({mode:"unsafe",order:["bogus","groceries","groceries"],spans:{groceries:100},hidden:["bogus"]},a);
  assert.equal(l.mode,"equal");assert.equal(l.order[0],"groceries");assert.equal(l.spans.groceries,1);assert.deepEqual(l.hidden,[]);
});
test("move, hide, resize and restore preserve others",()=>{
  let l=cleanLayout(null,a);let id=l.order[0];l=moveCard(l,a,id,1);
  assert.equal(l.order[1],id);l=toggleCard(l,a,id);
  assert.equal(visibleCards(a,l).some(c=>c.id===id),false);
  l=toggleCard(l,a,id);l=cycleSpan(l,a,id);
  assert.equal(l.spans[id],2);assert.equal(visibleCards(a,l).some(c=>c.id===id),true);
});
test("moveCard skips hidden neighbors, preserves hidden positions, and ignores hidden or boundary targets",()=>{
  const base=cleanLayout({mode:"split"},a);
  const [c0,c1,c2,c3]=base.order;
  let l=toggleCard(base,a,c1);
  l=moveCard(l,a,c0,1);
  assert.deepEqual(l.order.slice(0,4),[c2,c1,c0,c3]);
  assert.deepEqual(visibleCards(a,l).slice(0,3).map(c=>c.id),[c2,c0,c3]);
  l=moveCard(l,a,c0,1);
  assert.deepEqual(l.order.slice(0,4),[c2,c1,c3,c0]);
  assert.deepEqual(visibleCards(a,l).slice(0,3).map(c=>c.id),[c2,c3,c0]);
  l=moveCard(l,a,c0,-2);
  assert.deepEqual(l.order.slice(0,4),[c0,c1,c3,c2]);
  assert.deepEqual(moveCard(l,a,c0,0),l);
  assert.deepEqual(moveCard(l,a,c0,1.5),l);
  const leadingHidden=toggleCard(cleanLayout(null,a),a,c0);
  assert.deepEqual(moveCard(leadingHidden,a,c1,-1),leadingHidden);
  assert.deepEqual(moveCard(leadingHidden,a,c0,1),leadingHidden);
  const last=base.order[base.order.length-1],prev=base.order[base.order.length-2];
  const trailingHidden=toggleCard(cleanLayout(null,a),a,last);
  assert.deepEqual(moveCard(trailingHidden,a,prev,1),trailingHidden);
});
test("all layouts handle zero, one, and fifty modules",()=>{
  for (const n of [0,1,50,51]){let cards=Array.from({length:n},(_,i)=>({id:"c"+i,title:"Demo "+i}));
    const l=cleanLayout({mode:"mosaic"},cards);assert.equal(visibleCards(cards,l).length,n);assert.equal(new Set(l.order).size,n);}
});
test("only verified actionable items count as attention",()=>{
  const l=needsAttention(a,now);assert.equal(l.some(x=>x.id==="inventory"),false);
  assert.equal(l.every(x=>x.status==="verified"&&x.nextAction),true);
});
test("declarative rules produce deterministic trace",()=>{
  const result=evaluateRules(a,demoRules,{weekday:"Saturday"});
  assert.equal(result.trace.length,2);assert.equal(result.actions.length,2);
  assert.deepEqual(result.actions.map(x=>x.id),["demo-weekend","demo-verified"]);
});
test("malformed inputs fail closed",()=>{
  assert.deepEqual(projectForViewer(null,"designer-one"),[]);
  assert.deepEqual(projectForViewer(fixtureModules,null),[]);
});
