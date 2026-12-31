import {cartCatalogue,validOrderCart,type CartLine,type TeamOrderCart} from "./team-order-cart";
import {book,type Inventory,type CustodyAllocation} from "./inventory";
import {assertTracking} from "./inventory-tracking";
type StockRow={id:string;revision:number;body:Inventory};

export function lineStock(cart:TeamOrderCart,line:CartLine,row:StockRow|undefined){
  const remaining=line.quantity-(line.issued??0);
  const unavailable={remaining,free:0,maximum:0,missing:remaining,revision:0,eligible:false,consumable:false,canRoute:false};
  if(!row||row.id!==line.id||remaining<1)return unavailable;
  try{
    const article=cartCatalogue([row],cart.teamId,cart.teamSeasonId)[0];
    if(!article||article.title!==line.title)return unavailable;
    const consumable=assertTracking(row.body)==="consumable";
    const maximum=consumable?0:Math.min(remaining,article.maximum,article.free);
    return {remaining,free:article.free,maximum,missing:Math.max(0,remaining-article.free),revision:row.revision,eligible:true,consumable,canRoute:(row.body.trackingMode??"quantity")==="quantity"&&article.maximum>=remaining};
  }catch{return unavailable;}
}

export function bookCartLine(cart:TeamOrderCart,row:StockRow,quantity:number,due:string,today:string,custody:CustodyAllocation){
  if(!validOrderCart(cart)||!["submitted","reviewed"].includes(cart.cartState)||custody.teamSeasonId!==cart.teamSeasonId)throw Error("Bedarf prüfen");
  const line=cart.lines.find(l=>l.id===row.id);
  if(!line)throw Error("Artikel prüfen");
  const view=lineStock(cart,line,row);
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>view.maximum)throw Error("Menge prüfen");
  const stock=book(row.body,"issue",quantity,"team:"+cart.teamId,due,today,"","","","",custody);
  const lines=cart.lines.map(l=>l.id===line.id?{...l,issued:(l.issued??0)+quantity,reviewedShortage:0}:l);
  const next:TeamOrderCart={...cart,lines,cartState:lines.every(l=>l.issued===l.quantity)?"completed":"reviewed"};
  return {stock,cart:next};
}

/** Material review is not budget approval or an order. The current stock
 * snapshot must show an actual shortfall on the exact eligible quantity SKU. */
export function reviewCartShortage(cart:TeamOrderCart,row:StockRow){
  if(!validOrderCart(cart)||!["submitted","reviewed"].includes(cart.cartState))throw Error("Bedarf prüfen");
  const line=cart.lines.find(l=>l.id===row.id);if(!line)throw Error("Artikel prüfen");
  const view=lineStock(cart,line,row);
  if(!view.eligible||!view.canRoute||!view.missing||view.maximum>0||line.reviewedShortage===view.missing&&line.reviewedStockRevision===row.revision)throw Error("Lager zuerst");
  return {...cart,cartState:"reviewed" as const,lines:cart.lines.map(l=>l.id===row.id?{...l,reviewedShortage:view.missing,reviewedStockRevision:row.revision}:l)};
}
