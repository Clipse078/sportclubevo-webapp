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
assert.equal(decide(x,"b","approved",""),"approved");
assert.throws(()=>decide(x,"a","approved",""));
assert.throws(()=>decide(x,"c","approved",""));
assert.throws(()=>decide(x,"b","rejected"," "));
assert.equal(decide(x,"b","returned","Bitte ergänzen"),"returned");
assert.equal(decide({...x,state:"returned"},"a","submitted",""),"submitted");
assert.throws(()=>decide({...x,state:"approved"},"b","rejected","nein"));

});

import { book, loans, type Inventory } from "./inventory";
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
    material:{article:"id",title:"Ball · Lager",quantity:4,due:"2027-01-01",team:"x",teamName:"Test"}};
  const day="2026-12-25";
  const ok=decideRequest(req,"b","approved","",day,item);
  assert.equal(ok.issued?.stock.loans["team:x"],4);
  assert.equal(available(item.stock),12);
  assert.equal(decideRequest(req,"b","rejected","Nein",day,item).issued,undefined);
  assert.throws(()=>decideRequest(ok.request,"b","approved","",day,item));
  assert.throws(()=>decideRequest(req,"a","approved","",day,item));
  assert.throws(()=>decideRequest(req,"b","approved","",day,{...item,variant:"XL"}));
  assert.throws(()=>decideRequest(req,"b","approved","",day,{...item,stock:{...item.stock,total:2}}));
  assert.throws(()=>decideRequest(req,"b","approved","","2027-03-01",item));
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
