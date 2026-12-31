import {describe,it,expect} from "vitest";
import {cartCatalogue,cartLines,type TeamOrderCart} from "./team-order-cart";
import {bookCartLine,lineStock,reviewCartShortage} from "./team-order-fulfilment";
import {loans,type Inventory} from "./inventory";
const body:Inventory={title:"Ball",category:"Training",location:"private",note:"private",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:"s",minimum:1,target:5}]};
const row={id:"ball",revision:1,body};
const cart:TeamOrderCart={type:"team-material-cart-v1",orderOwner:"trainer",teamId:"t",teamSeasonId:"s",cartState:"submitted",lines:cartLines(cartCatalogue([row],"t","s"),[{id:"ball",revision:1,quantity:4}])};
const custody={id:"lot",teamSeasonId:"s",personId:"p"};
describe("cart stock-first fulfilment",()=>{
  it("books only free stock and leaves remaining demand without reservation",()=>{
    expect(lineStock(cart,cart.lines[0],row)).toMatchObject({free:2,maximum:2,remaining:4,missing:2});
    const next=bookCartLine(cart,row,2,"2027-06-30","2026-12-31",custody);
    expect(next.cart.cartState).toBe("reviewed");expect(next.cart.lines[0].issued).toBe(2);
    expect(loans(next.stock)).toEqual([{holder:"team:t",quantity:2,due:"2027-06-30",custody}]);
    expect(lineStock(next.cart,next.cart.lines[0],{...row,revision:2,body:next.stock})).toMatchObject({remaining:2,maximum:0,missing:2});
    expect(body.stock.loans).toEqual({});expect(cart.lines[0].issued).toBeUndefined();
  });
  it("closes a fully issued cart",()=>{
    const fully={...cart,lines:cartLines(cartCatalogue([row],"t","s"),[{id:"ball",revision:1,quantity:2}])};
    expect(bookCartLine(fully,row,2,"2027-06-30","2026-12-31",custody).cart.cartState).toBe("completed");
  });
  it("rejects overissue, wrong season, withdrawn and changed or archived article",()=>{
    for(const quantity of [0,3,1.5])expect(()=>bookCartLine(cart,row,quantity,"2027-06-30","2026-12-31",custody)).toThrow();
    expect(()=>bookCartLine(cart,row,1,"2027-06-30","2026-12-31",{...custody,teamSeasonId:"other"})).toThrow();
    expect(()=>bookCartLine({...cart,cartState:"withdrawn"},row,1,"2027-06-30","2026-12-31",custody)).toThrow();
    for(const altered of [{...body,title:"Replacement"},{...body,archived:true},{...body,kitTargets:[]}])expect(()=>bookCartLine(cart,{...row,body:altered},1,"2027-06-30","2026-12-31",custody)).toThrow();
  });
  it("keeps consumption outside loan issue",()=>{
    const item:Inventory={...body,trackingMode:"consumable",kitTargets:[],orderRule:{visible:true,limit:5}};
    const record={...cart,lines:cartLines(cartCatalogue([{...row,body:item}],"t","s"),[{id:"ball",revision:1,quantity:4}])};
    expect(lineStock(record,record.lines[0],{...row,body:item})).toMatchObject({consumable:true,maximum:0});
    expect(()=>bookCartLine(record,{...row,body:item},1,"2027-06-30","2026-12-31",custody)).toThrow();
  });
});

describe("explicit shortage review",()=>{
  it("requires stock first and only records planning, never stock",()=>{
    expect(()=>reviewCartShortage(cart,row)).toThrow();
    const issued=bookCartLine(cart,row,2,"2027-06-30","2026-12-31",custody);
    const next=reviewCartShortage(issued.cart,{...row,revision:2,body:issued.stock});
    expect(next.cartState).toBe("reviewed");expect(next.lines[0].reviewedShortage).toBe(2);
    expect(issued.cart.lines[0].reviewedShortage).toBe(0);
    expect(()=>reviewCartShortage(next,{...row,revision:2,body:issued.stock})).toThrow();
  });
});
