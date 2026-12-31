import { test } from "vitest";
import {strict as assert} from "node:assert";
import {available, move, decide} from "./workflows";
test("stock accounting and independent review", () => {
const stock = {total:10, repair:1, loans:{}};
const issued = move(stock,"issue",7,"team:a");
assert.equal(available(issued),2);
assert.equal(available(stock),9);
assert.equal(available(move(issued,"return",3,"team:a")),5);
assert.throws(()=>move(issued,"return",8,"team:a"));
assert.throws(()=>move(issued,"return",1,"team:b"));
assert.throws(()=>move(issued,"issue",3,"team:b"));
assert.throws(()=>move(issued,"loss",3));
assert.throws(()=>move(stock,"repair",2));
assert.throws(()=>move(stock,"receive",0.5));
const x = {owner:"a",reviewer:"b",state:"submitted"} as const;
assert.equal(decide(x,"b","approved","Grund"),"approved");
assert.throws(()=>decide(x,"a","approved",""));
assert.throws(()=>decide(x,"c","approved",""));
assert.throws(()=>decide(x,"b","rejected"," "));
assert.equal(decide(x,"b","returned","Bitte ergänzen"),"returned");
assert.throws(()=>decide({...x,state:"returned"},"a","submitted",""));
assert.throws(()=>decide(x,"b","approved"," "));
assert.throws(()=>decide({...x,state:"approved"},"b","rejected","nein"));

});

import { book, loans, stocktake, type Inventory } from "./inventory";
test("partial returns settle earliest due, losses consume only borrowed units",()=>{
  const item:Inventory={title:"Ball",category:"Material",location:"Lager",note:"",detail:"",minimum:1,archived:false,stock:{total:12,repair:0,loans:{}}};
  const day="2026-12-25";
  const a=book(item,"issue",3,"person:a","2027-01-01",day);
  const b=book(a,"issue",5,"person:a","2026-12-30",day);
  const c=book(b,"return",6,"person:a","",day);
  assert.deepEqual(loans(c),[{holder:"person:a",quantity:2,due:"2027-01-01"}]);
  assert.equal(available(c.stock),10);
  assert.equal(available(b.stock),4);
  const d=book(c,"missing",2,"person:a","",day);
  assert.equal(d.stock.total,10);
  assert.equal(available(d.stock),10);
  assert.deepEqual(loans(d),[]);
  assert.throws(()=>book(d,"issue",1,"person:b","2026-02-31",day));
  assert.throws(()=>book(d,"issue",1,"person:b","2026-12-24",day));
  assert.throws(()=>book(b,"missing",1,"person:b","",day));
  assert.throws(()=>book({...b,archived:true},"receive",1,"","",day));
  assert.throws(()=>loans({...b,lots:[]}));
  assert.equal(loans({...b,lots:undefined})[0].quantity,8);
});
import { decideRequest, visibleTo, type Application } from "./requests";
test("material request requires independent approval, current stock and unchanged item",()=>{
  const item:Inventory={title:"Ball",category:"Material",location:"Lager",note:"",detail:"",minimum:1,archived:false,stock:{total:12,repair:0,loans:{}}};
  const req:Application={title:"Test",category:"Sport",note:"Test",reason:"",owner:"a",reviewer:"b",state:"submitted",
    material:{article:"id",title:"Ball · Lager",quantity:4,due:"2027-01-01",team:"x",teamName:"Test",teamSeasonId:"season-x",personId:"person-x"}};
  const day="2026-12-25";
  const ok=decideRequest(req,"b","approved","Grund",day,item,"allocation-test");
  assert.equal(ok.issued?.stock.loans["team:x"],4);
  assert.deepEqual(ok.issued?.lots?.[0].custody,{id:"allocation-test",teamSeasonId:"season-x",personId:"person-x"});
  assert.equal(ok.request.material?.allocationId,"allocation-test");
  assert.throws(()=>decideRequest({...req,material:{...req.material!,teamSeasonId:undefined}},"b","approved","Grund",day,item,"allocation-test"));
  assert.throws(()=>decideRequest(req,"b","approved","Grund",day,{...item,sample:true},"allocation-test"));
  assert.equal(available(item.stock),12);
  assert.equal(decideRequest(req,"b","rejected","Nein",day,item).issued,undefined);
  assert.throws(()=>decideRequest(ok.request,"b","approved","Grund",day,item));
  assert.throws(()=>decideRequest(req,"a","approved","Grund",day,item));
  assert.throws(()=>decideRequest(req,"b","approved","Grund",day,{...item,variant:"XL"},"allocation-test"));
  assert.throws(()=>decideRequest(req,"b","approved","Grund",day,{...item,stock:{...item.stock,total:2}},"allocation-test"));
  assert.throws(()=>decideRequest(req,"b","approved","Grund","2027-03-01",item,"allocation-test"));
  assert.equal(visibleTo({...req,reviewer:"c"},"b"),false);
  assert.equal(visibleTo({...req,state:"draft"},"b"),false);
  assert.equal(visibleTo(req,"b"),true);
});

import {reviewChoice} from "./requests";
test("review requires exactly one explicit decision and a written reason",()=>{
  const data=new FormData();
  assert.throws(()=>reviewChoice(data));
  data.set("decision","approved");
  assert.throws(()=>reviewChoice(data));
  data.set("reason","  ");
  assert.throws(()=>reviewChoice(data));
  data.set("reason","Test");
  for(const choice of ["approved","returned","rejected"]){
    data.set("decision",choice);
    assert.equal(reviewChoice(data),choice);
  }
  data.append("decision","approved");
  assert.throws(()=>reviewChoice(data));
  data.set("decision","submitted");
  assert.throws(()=>reviewChoice(data));
});

test("stock remains reconciled through 1,000 mixed bookings and rejected retries",()=>{
  let item:Inventory={title:"Test",category:"A",location:"A",note:"",detail:"",minimum:1,
    archived:false,stock:{total:50,repair:0,loans:{}}};
  const actions=["receive","issue","issue","return","damage","repair","loss","missing"] as const;
  const borrowers=["person:a","team:b","team:c"];
  let seed=31;
  const random=(n:number)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(n*seed/4294967296);
  };
  let total=50,service=0,free=50,accepted=0;
  const custody=[0,0,0];
  for(let i=0;i<1000;i++){
    const op=actions[random(actions.length)],index=random(3),qty=1+random(4);
    const before=JSON.stringify(item);
    const attempt=()=>book(item,op,qty,borrowers[index],"2027-01-12","2026-12-25");
    const permitted=op==="receive" || qty<=(op==="repair"?service:
      op==="return"||op==="missing"?custody[index]:free);
    if(!permitted){
      assert.throws(attempt);
      assert.equal(JSON.stringify(item),before);
      continue;
    }
    const after=attempt();
    assert.equal(JSON.stringify(item),before);
    item=after;
    accepted++;
    switch(op){
      case "receive":total+=qty;free+=qty;break;
      case "issue":custody[index]+=qty;free-=qty;break;
      case "return":custody[index]-=qty;free+=qty;break;
      case "damage":service+=qty;free-=qty;break;
      case "repair":service-=qty;free+=qty;break;
      case "loss":total-=qty;free-=qty;break;
      case "missing":total-=qty;custody[index]-=qty;break;
    }
    assert.equal(item.stock.total,total);
    assert.equal(item.stock.repair,service);
    assert.equal(available(item.stock),free);
    const lots=loans(item);
    borrowers.forEach((holder,j)=>assert.equal(
      lots.filter(l=>l.holder===holder).reduce((sum,l)=>sum+l.quantity,0),custody[j]));
  }
  assert.ok(accepted>250 && accepted<900);
});

import { byBorrower, requiresReason } from "./inventory";
test("defective returns stay unavailable, including simultaneous repair write-off",()=>{
  const item:Inventory={title:"Test",category:"A",location:"A",note:"",detail:"",minimum:1,
    archived:false,stock:{total:8,repair:0,loans:{}}};
  const today="2026-12-25";
  const out=book(item,"issue",8,"team:t","2026-12-27",today);
  const damaged=book(out,"broken",3,"team:t","",today,"","Ventil defekt");
  assert.equal(damaged.movementNote,"Ventil defekt");
  assert.deepEqual(damaged.stock,{total:8,repair:3,loans:{"team:t":5}});
  assert.equal(available(damaged.stock),0);
  assert.throws(()=>book(damaged,"issue",1,"team:w","2027-01-01",today));
  assert.throws(()=>book(damaged,"broken",6,"team:t","",today));
  assert.throws(()=>book(damaged,"discard",4,"","",today));
  const writtenOff=book(damaged,"discard",2,"","",today);
  assert.equal(available(writtenOff.stock),0);
  assert.equal(writtenOff.stock.total,6);
  assert.equal(writtenOff.stock.repair,1);
  assert.equal(writtenOff.movementNote,"");
  assert.equal(available(book(writtenOff,"repair",1,"","",today).stock),1);
  assert.ok(requiresReason("broken") && requiresReason("discard") && requiresReason("loss"));
  assert.equal(out.stock.loans["team:t"],8);
});
test("extension applies to exactly one holder and due date, then FIFO considers new terms",()=>{
  const item:Inventory={title:"Test",category:"A",location:"A",note:"",detail:"",minimum:1,
    archived:false,stock:{total:15,repair:0,loans:{}}};
  const today="2026-12-25", first="2026-12-26", next="2026-12-29", last="2027-01-15";
  let x=book(item,"issue",3,"team:t",first,today);
  x=book(x,"issue",2,"team:t",first,today);
  x=book(x,"issue",4,"team:t",next,today);
  x=book(x,"issue",5,"person:b",first,today);
  assert.throws(()=>book(x,"extend",4,"team:t",last,today,first));
  assert.throws(()=>book(x,"extend",5,"team:t",first,today,first));
  assert.throws(()=>book(x,"extend",5,"team:t","2027-02-29",today,first));
  assert.throws(()=>book(x,"extend",5,"team:w",last,today,first));
  const y=book(x,"extend",5,"team:t",last,next,first);
  assert.deepEqual(y.stock,x.stock);
  assert.deepEqual(byBorrower(y)[0].dates,[[next,4],[last,5]]);
  assert.deepEqual(byBorrower(y)[1].dates,[[first,5]]);
  assert.deepEqual(byBorrower(book(y,"return",6,"team:t","",today))[0].dates,[[last,3]]);
  assert.deepEqual(byBorrower(x)[0].dates,[[first,5],[next,4]]);
});

test("submission holds exact stock, approval converts it to custody, and rejection releases it",()=>{
  const record:Application={owner:"a",reviewer:"b",state:"draft",note:"Test",title:"Test",category:"Material",reason:"",
    material:{article:"id",title:"Kegel",team:"t",teamName:"Team",quantity:4,due:"2026-12-30",teamSeasonId:"season-t",personId:"person-t"}};
  const item:Inventory={title:"Kegel",category:"",location:"",note:"",detail:"",minimum:0,archived:false,
    stock:{total:4,repair:0,loans:{}}};
  const day="2026-12-25";
  const result=decideRequest(record,"a","submitted","",day,item,"allocation-test","request-test");
  assert.equal(result.issued,undefined);
  assert.equal(available(item.stock),4);
  assert.equal(result.request.material?.reservationId,"request-test");
  const held=result.reservationChange!.item;
  assert.equal(available(held.stock),0);
  assert.deepEqual(held.stock.reservations,{"request-test":4});
  assert.deepEqual(held.stock.loans,{});
  const issued=decideRequest(result.request,"b","approved","Test",day,held,"allocation-test","request-test");
  assert.equal(available(issued.issued!.stock),0);
  assert.deepEqual(issued.issued!.stock.reservations,{});
  assert.deepEqual(issued.issued!.stock.loans,{"team:t":4});
  assert.equal(issued.request.material?.reservationId,undefined);
  for(const target of ["returned","rejected","withdrawn"] as const){
    const release=decideRequest(result.request,target==="withdrawn"?"a":"b",target,"Test",day,{...held,title:"Umbenannt"},"allocation-test","request-test");
    assert.equal(available(release.reservationChange!.item.stock),4);
    assert.equal(release.request.material?.reservationId,undefined);
  }
  assert.throws(()=>decideRequest(record,"a","submitted","","2027-01-01",item,"allocation-test","request-test"));
  assert.throws(()=>decideRequest(record,"a","submitted","",day,{...item,archived:true},"allocation-test","request-test"));
  assert.throws(()=>decideRequest(result.request,"b","approved","Test",day,held,"allocation-test","wrong-request"));
  assert.throws(()=>decideRequest(result.request,"b","approved","Test",day,item,"allocation-test","request-test"));
});

import { returnWindow, shiftDay } from "./inventory";
test("club-local return windows count units across borrowers, overlap and year boundaries without leaking names",()=>{
  const day="2026-12-26",until=shiftDay(day,6);
  assert.equal(until,"2027-01-01");
  assert.equal(shiftDay("2028-02-28",1),"2028-02-29");
  const x:Inventory={title:"Test",category:"Test",location:"Test",note:"",detail:"",minimum:1,archived:false,
    stock:{total:20,repair:0,loans:{"person:legacy":1}}};
  const a=book(x,"issue",3,"team:a",day,"2026-12-15");
  const b=book(a,"issue",2,"team:a","2026-12-21","2026-12-15");
  const c=book(b,"issue",5,"team:b",until,day);
  const d=book(c,"issue",1,"team:b",shiftDay(until,1),day);
  assert.deepEqual(returnWindow(d,day,until),{late:2,soon:8,firstLate:"2026-12-21",firstSoon:day});
  const e=book(d,"return",4,"team:a","",day);
  assert.deepEqual(returnWindow(e,day,until),{late:0,soon:6,firstLate:"",firstSoon:day});
});

import {inventoryHandoff, issuePreview} from "./requests";
test("approval preview is unavailable for changed teams, articles, expired dates and missing or insufficient balance",()=>{
  const today="2026-12-26";
  const request={title:"Set · M",article:"set",team:"t",teamName:"Test",quantity:2,due:today};
  const offer={id:"set",name:"Set · M",free:2},team={id:"t",name:"Test"};
  const preview=issuePreview(request,today,offer,team);
  assert.equal(preview.ready,true);
  assert.match(preview.message,/nach Ausgabe 0 frei/);
  assert.equal(issuePreview(request,today,undefined,team).ready,false);
  assert.equal(issuePreview(request,today,offer).ready,false);
  for(const changed of [{id:"other"},{name:"Umbenannt"}]){
    assert.equal(issuePreview(request,today,{...offer,...changed},team).ready,false);
    assert.equal(issuePreview(request,today,offer,{...team,...changed}).ready,false);
  }
  for(const free of [-1,1,NaN,1.2])assert.equal(issuePreview(request,today,{...offer,free},team).ready,false);
  assert.equal(issuePreview(request,"2026-12-27",offer,team).ready,false);
});

test("specific returns, damage and loss cannot consume another date or borrower",()=>{
  const item:Inventory={title:"Test",category:"Material",location:"Lager",note:"",detail:"",minimum:1,
    archived:false,stock:{total:15,repair:0,loans:{"team:a":2}}};
  const day="2026-12-25",first="2027-01-01",second="2027-02-01";
  let x=book(item,"issue",5,"team:a",first,day);
  x=book(x,"issue",2,"team:a",second,day);
  x=book(x,"issue",1,"team:a",second,day);
  x=book(x,"issue",4,"person:b",second,day);
  for(const action of ["return","broken","missing"] as const){
    assert.throws(()=>book(x,action,4,"team:a","",day,"","Test",second));
    assert.throws(()=>book(x,action,1,"team:a","",day,"","Test","2028-01-01"));
    const result=book(x,action,2,"team:a","",day,"","Test",second);
    assert.deepEqual(byBorrower(result)[0].dates,[["",2],[first,5],[second,1]]);
    assert.equal(result.stock.loans["person:b"],4);
    assert.equal(result.stock.repair,action==="broken"?2:0);
    assert.equal(result.stock.total,action==="missing"?13:15);
    assert.equal(available(result.stock),action==="return"?3:1);
  }
  assert.deepEqual(byBorrower(book(x,"return",1,"team:a","",day,"","","undated"))[0].dates,[["",1],[first,5],[second,3]]);
  assert.deepEqual(byBorrower(x)[0].dates,[["",2],[first,5],[second,3]]);
  assert.throws(()=>book(x,"damage",1,"","",day,"","Test",first));
});

test("physical counts correct only free stock, including zero and verified matches",()=>{
  const item:Inventory={title:"Trikot",category:"",location:"",note:"",detail:"team:t",movementNote:"Alt",minimum:2,
    archived:false,stock:{total:12,repair:2,loans:{"team:t":5}},lots:[{holder:"team:t",quantity:5,due:"2027-01-01"}]};
  const today="2026-12-26";
  const match=stocktake(item,5,today,"");
  assert.equal(match.lastCount,today);
  assert.equal(match.detail+match.movementNote,"");
  for(const n of [0,3,9]){
    const next=stocktake(item,n,today," Test ");
    assert.deepEqual(next.stock,{...item.stock,total:n+7});
    assert.equal(next.movementNote,"Test");
    assert.deepEqual(next.lots,item.lots);
    assert.equal(available(next.stock),n);
  }
  assert.equal(item.stock.total,12);
  for(const n of [-1,0.1,NaN,10000000])assert.throws(()=>stocktake(item,n,today,"Test"));
  assert.throws(()=>stocktake(item,4,today," "));
  assert.throws(()=>stocktake({...item,lots:[]},5,today,""));
  assert.throws(()=>stocktake({...item,archived:true},5,today,""));
  assert.throws(()=>stocktake(item,5,today,"a".repeat(301)));
});

test("approved request handoff shows only a verified team-wide balance, including zero",()=>{
  const m={article:"kit",title:"Kegel · S · Halle",quantity:2,due:"2027-01-01",team:"t1",teamName:"Team"};
  const team={id:"t1",name:"Team"};
  const item={id:"kit",title:"Kegel",variant:"S",location:"Halle",held:6,note:"private"};
  assert.deepEqual(inventoryHandoff(m,item,team),{held:6,href:"/vereinsleitung/material?item=kit#inventory"});
  assert.equal(inventoryHandoff(m,{...item,held:0},team)?.held,0);
  for(const held of [-1,null,1.5,NaN])assert.equal(inventoryHandoff(m,{...item,held},team),null);
  for(const changed of [{id:"other"},{location:"Stadion"},{variant:"L"}])
    assert.equal(inventoryHandoff(m,{...item,...changed},team),null);
  assert.equal(inventoryHandoff(m,undefined,team),null);
  for(const other of [undefined,{...team,name:"Neu"},{...team,id:"t2"}])
    assert.equal(inventoryHandoff(m,item,other),null);
});


test("stock-first shortage review holds only available stock and never creates a purchase or partial issue",()=>{
  const day="2026-12-25", id="request-test", allocation="allocation-test";
  const draft:Application={owner:"a",reviewer:"b",state:"draft",note:"Test",title:"Test",category:"Material",reason:"",
    material:{article:"id",title:"Kegel",team:"t",teamName:"Team",quantity:5,due:"2026-12-30",teamSeasonId:"season-t",personId:"person-t"}};
  const item:Inventory={title:"Kegel",category:"",location:"",note:"",detail:"",minimum:0,archived:false,
    stock:{total:4,repair:0,loans:{},reservations:{other:2}}};
  const submit=(review?:number,stock=item)=>decideRequest(draft,"a","submitted","",day,stock,allocation,id,review);
  assert.throws(()=>submit());
  assert.throws(()=>submit(2));
  const result=submit(3);
  const held=result.reservationChange!.item;
  assert.deepEqual(result.request.material?.shortage,{reservedAtSubmission:2,missingAtSubmission:3});
  assert.deepEqual(held.stock.reservations,{other:2,[id]:2});
  assert.equal(result.issued,undefined);
  assert.throws(()=>decideRequest(result.request,"b","approved","Test",day,held,allocation,id));
  const more=book(held,"receive",3,"","",day);
  const approval=decideRequest(result.request,"b","approved","Test",day,more,allocation,id);
  assert.deepEqual(approval.issued?.stock.loans,{"team:t":5});
  assert.deepEqual(approval.issued?.stock.reservations,{other:2});
  assert.equal(approval.request.material?.shortage,undefined);
  const withdrawal=decideRequest(result.request,"a","withdrawn","",day,held,allocation,id);
  assert.equal(withdrawal.reservationChange?.quantity,2);
  assert.deepEqual(withdrawal.reservationChange?.item.stock.reservations,{other:2});
  assert.equal(withdrawal.request.material?.shortage,undefined);
  const empty={...item,stock:{...item.stock,total:2}};
  const zero=submit(5,empty);
  assert.equal(zero.reservationChange,undefined);
  assert.equal(zero.request.material?.reservationId,undefined);
  assert.deepEqual(zero.request.material?.shortage,{reservedAtSubmission:0,missingAtSubmission:5});
  assert.throws(()=>decideRequest(zero.request,"b","approved","Test",day,empty,allocation,id));
  assert.equal(decideRequest(zero.request,"a","withdrawn","",day,undefined,allocation,id).request.material?.shortage,undefined);
  assert.throws(()=>submit(3,{...item,archived:true}));
  assert.throws(()=>submit(3,{...item,stock:{...item.stock,total:9}}));
});
