import {describe,it,expect} from "vitest";
import {assertTracking,normalizedSerial} from "./inventory-tracking";
import {book,stocktake,transferCustody,type Inventory} from "./inventory";
import {planBatch,type BatchInput} from "./inventory-batch";
import {withKitTarget} from "./team-kit";
import {articleLabel,decideRequest,type Application} from "./requests";
const date="2027-01-01",due="2027-02-01";
const quantity:Inventory={title:"Item",category:"",location:"",note:"",detail:"",minimum:0,archived:false,stock:{total:10,repair:0,loans:{}}};
const serial:Inventory={...quantity,stock:{total:1,repair:0,loans:{}},trackingMode:"serialized",serialNumber:"CAM-01"};
const consumable:Inventory={...quantity,trackingMode:"consumable"};
const batch:BatchInput={holder:"person:p",due,note:"",rows:[{id:"item",revision:1,quantity:1,action:"issue",returnDue:""}]};
describe("tracking modes",()=>{
  it("legacy stock is quantity-tracked and retains multiple loans",()=>{expect(assertTracking(quantity)).toBe("quantity");expect(book(quantity,"issue",2,"person:p",due,date).stock.loans).toEqual({"person:p":2});});
  it("serial identifier canonicalizes ASCII and rejects whitespace and URLs",()=>{expect(normalizedSerial(" cam-01 ")).toBe("CAM-01");expect(normalizedSerial("a/b")).toBeNull();expect(normalizedSerial("ß")).toBeNull();});
  it("serialized assets require exactly one physical asset per canonical record",()=>{
    expect(assertTracking(serial)).toBe("serialized");
    expect(()=>book(serial,"receive",1,"","",date)).toThrow();
    expect(()=>book(serial,"issue",2,"person:p",due,date)).toThrow();
    expect(()=>stocktake(serial,2,date,"count")).toThrow();
    expect(()=>assertTracking({...serial,serialNumber:""})).toThrow();
    expect(()=>assertTracking({...serial,minimum:2})).toThrow();
    expect(()=>withKitTarget(serial,"s",{minimum:0,target:2})).toThrow();
  });
  it("serial identity survives issue, return, repair, loss and later recovery",()=>{
    const loan=book(serial,"issue",1,"person:p",due,date);expect(loan.serialNumber).toBe("CAM-01");
    const returned=book(loan,"return",1,"person:p","",date);
    const repair=book(returned,"damage",1,"","",date,"","condition");
    const fixed=book(repair,"repair",1,"","",date);
    const loss=book(fixed,"loss",1,"","",date,"","loss");
    expect(loss.stock.total).toBe(0);expect(book(loss,"receive",1,"","",date).serialNumber).toBe("CAM-01");
  });
  it("consumable movement reduces total, requires reason, creates no loan/repair",()=>{
    const next=book(consumable,"consume",3,"","",date,"","tape used");
    expect(next.stock).toEqual({total:7,repair:0,loans:{}});expect(next.movementNote).toBe("tape used");expect(consumable.stock.total).toBe(10);
    expect(()=>book(consumable,"consume",1,"","",date)).toThrow();
    expect(()=>book(consumable,"consume",11,"","",date,"","used")).toThrow();
    expect(()=>book(quantity,"consume",1,"","",date,"","used")).toThrow();
    expect(()=>book(consumable,"consume",1,"person:p","",date,"","used")).toThrow();
  });
  it("rejects direct, batch, repair, handover and kit allocations for consumables",()=>{
    expect(()=>book(consumable,"issue",1,"person:p",due,date)).toThrow();
    expect(()=>book(consumable,"damage",1,"","",date)).toThrow();
    expect(planBatch(batch,[{id:"item",revision:1,body:consumable}],date)).toEqual({ok:false,reason:"stock"});
    expect(()=>withKitTarget(consumable,"s",{minimum:1,target:2})).toThrow();
    expect(()=>transferCustody(consumable,"team:t",1,"","undated",due,date,"x",{id:"a",teamSeasonId:"s",personId:"p"})).toThrow();
  });
  it("serialized approval uses the same canonical identity and preserves serial through approved issue",()=>{
    const req:Application={owner:"owner",reviewer:"reviewer",state:"submitted",title:"Serial request",category:"",note:"",reason:"",material:{article:"item",title:articleLabel(serial),team:"t",teamName:"Team",teamSeasonId:"s",personId:"p",quantity:1,due}};
    expect(articleLabel(serial)).toBe("Item · CAM-01");
    const result=decideRequest(req,"reviewer","approved","approved",date,serial,"alloc");
    expect(result.issued?.serialNumber).toBe("CAM-01");
    expect(result.issued?.lots?.[0].custody?.teamSeasonId).toBe("s");
    expect(()=>decideRequest({...req,material:{...req.material!,title:"Item"}},"reviewer","approved","approved",date,serial,"alloc")).toThrow();
  });
  it("serial batch booking is one unit only and holds canonical ID",()=>{
    const valid=planBatch(batch,[{id:"item",revision:1,body:serial}],date);
    expect(valid.ok&&valid.entries[0].body.serialNumber).toBe("CAM-01");
    expect(planBatch({...batch,rows:[{...batch.rows[0],quantity:2}]},[{id:"item",revision:1,body:serial}],date)).toEqual({ok:false,reason:"stock"});
  });
});

describe("tracking and procurement holds",()=>{
  const request=(item:Inventory,quantity:number):Application=>({owner:"owner",reviewer:"reviewer",state:"draft",title:"Tracking reservation",category:"",note:"Synthetic",reason:"",material:{article:"item",title:articleLabel(item),team:"t",teamName:"Team",teamSeasonId:"s",personId:"p",quantity,due}});
  it("holds exactly one serialized item before approval, never an impossible multi-unit shortage",()=>{
    expect(()=>decideRequest(request(serial,2),"owner","submitted","",date,serial,"alloc","reservation",1)).toThrow();
    const held=decideRequest(request(serial,1),"owner","submitted","",date,serial,"alloc","reservation");
    expect(held.issued).toBeUndefined();
    expect(held.reservationChange?.item.stock).toEqual({total:1,repair:0,loans:{},reservations:{reservation:1}});
    expect(held.reservationChange?.item.serialNumber).toBe("CAM-01");
    expect(()=>stocktake(held.reservationChange!.item,0,date,"count loss")).toThrow();
    const issued=decideRequest(held.request,"reviewer","approved","approved",date,held.reservationChange!.item,"alloc","reservation");
    expect(issued.issued?.stock).toEqual({total:1,repair:0,loans:{"team:t":1},reservations:{}});
    expect(issued.issued?.serialNumber).toBe("CAM-01");
  });
  it("rejects consumable holds on submission including shortage paths and invalid persisted holds",()=>{
    expect(()=>decideRequest(request(consumable,1),"owner","submitted","",date,consumable,"alloc","reservation")).toThrow();
    expect(()=>decideRequest(request(consumable,11),"owner","submitted","",date,consumable,"alloc","reservation",1)).toThrow();
    expect(()=>assertTracking({...consumable,stock:{...consumable.stock,reservations:{reservation:1}}})).toThrow();
  });
});
