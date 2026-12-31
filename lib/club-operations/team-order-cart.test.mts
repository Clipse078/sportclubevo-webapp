import {describe,it,expect} from "vitest";
import {cartCatalogue,cartLines,validOrderCart} from "./team-order-cart";
import {visibleTo} from "./requests";
import type {RequestRecord} from "./workflows";
import type {Inventory} from "./inventory";
const item:Inventory={title:"Ball",category:"Training",location:"Private storage",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:"s",minimum:1,target:5}]};
const rows=[{id:"ball",revision:3,body:item}];
const catalogue=cartCatalogue(rows,"t","s");
describe("team-season planning cart",()=>{
  it("projects only the exact configured team-season and safe article data",()=>{
    expect(catalogue).toEqual([{id:"ball",revision:3,title:"Ball",category:"Training",gap:5,free:2,maximum:5,source:"kit"}]);
    expect(cartCatalogue(rows,"t","other")).toEqual([]);
    expect(JSON.stringify(catalogue)).not.toContain("Private");
    expect(cartCatalogue([{...rows[0],body:{...item,archived:true}}],"t","s")).toEqual([]);
    expect(cartCatalogue([{...rows[0],body:{...item,trackingMode:"consumable"}}],"t","s")).toEqual([]);
  });
  it("preserves stock and labels actual shortage without creating a reservation",()=>{
    const lines=cartLines(catalogue,[{id:"ball",revision:3,quantity:4}]);
    expect(lines[0].missing).toBe(2);
    expect(item.stock).toEqual({total:2,repair:0,loans:{}});
    const record={type:"team-material-cart-v1",orderOwner:"trainer",teamId:"t",teamSeasonId:"s",cartState:"submitted",lines};
    expect(validOrderCart(record)).toBe(true);expect(visibleTo(record as unknown as RequestRecord,"trainer")).toBe(false);
  });
  it("rejects duplicate, stale, unknown and excess choices",()=>{
    const valid={id:"ball",revision:3,quantity:4};
    for(const choices of [[valid,valid],[{...valid,revision:2}],[{...valid,id:"other"}],[{...valid,quantity:6}],[{...valid,quantity:0}],[{...valid,quantity:1.5}]])expect(()=>cartLines(catalogue,choices)).toThrow();
    expect(validOrderCart({owner:"trainer",state:"submitted"})).toBe(false);
  });
});
