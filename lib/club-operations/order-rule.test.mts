import {describe,it,expect} from "vitest";
import {withOrderRule,orderRule} from "./order-rule";
import {cartCatalogue,cartLines} from "./team-order-cart";
import type {Inventory} from "./inventory";
const item:Inventory={title:"Training cones",category:"Training",location:"Private store",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:3,repair:0,loans:{}}};
const catalogue=(body:Inventory)=>cartCatalogue([{id:"article",revision:5,body}],"team","season");
describe("explicit trainer catalogue publication",()=>{
  it("does not publish legacy articles without a configured own kit or explicit rule",()=>expect(catalogue(item)).toEqual([]));
  it("publishes exact safe article fields, enforces per-cart limit, preserves stock",()=>{
    const next=withOrderRule(item,true,4);
    expect(next.stock).toEqual(item.stock);expect(item.orderRule).toBeUndefined();
    expect(orderRule(next)).toEqual({visible:true,limit:4});
    const rows=catalogue(next);expect(rows).toEqual([{id:"article",revision:5,title:"Training cones",category:"Training",gap:null,free:3,maximum:4,source:"catalogue"}]);
    expect(cartLines(rows,[{id:"article",revision:5,quantity:4}])[0].missing).toBe(1);
    expect(()=>cartLines(rows,[{id:"article",revision:5,quantity:5}])).toThrow();
    expect(catalogue(withOrderRule(next,false,null))).toEqual([]);
  });
  it("only configured own kit remains when publication is disabled and cap applies when enabled",()=>{
    const kit={...item,kitTargets:[{teamSeasonId:"season",minimum:1,target:5}]};
    expect(catalogue(kit)[0].maximum).toBe(5);
    expect(catalogue(withOrderRule(kit,true,2))[0].maximum).toBe(2);
    expect(catalogue(withOrderRule(withOrderRule(kit,true,2),false,null))[0].maximum).toBe(5);
  });
  it("allows planning-only published consumables, never broad serial exposure",()=>{
    const tape={...item,trackingMode:"consumable" as const};
    expect(catalogue(withOrderRule(tape,true,8))[0].maximum).toBe(8);
    const serial={...item,trackingMode:"serialized" as const,serialNumber:"CAM-1",stock:{total:1,repair:0,loans:{}}};
    expect(()=>withOrderRule(serial,true,1)).toThrow();
    expect(catalogue(serial)).toEqual([]);
  });
  it("rejects malformed limits, archived or sample records, and corrupt rule",()=>{
    for(const limit of [0,1.3,1001,NaN])expect(()=>withOrderRule(item,true,limit)).toThrow();
    expect(()=>withOrderRule({...item,sample:true},true,1)).toThrow();
    expect(()=>withOrderRule({...item,archived:true},true,1)).toThrow();
    expect(()=>withOrderRule(item,false,1)).toThrow();
    expect(()=>orderRule({...item,orderRule:{visible:true,limit:0}})).toThrow();
  });
});
