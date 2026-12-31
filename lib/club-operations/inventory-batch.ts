import { book, moves, requiresReason, transferCustody, type Inventory } from "./inventory";

export const BATCH_LIMIT=25;
export const BATCH_RESULT_LIMIT=100;
export type BatchRow={id:string;revision:number;quantity:number;action:"issue"|"return"|"broken"|"missing"|"handover";returnDue:string;allocation?:string};
export type BatchInput={holder:string;due:string;note:string;rows:BatchRow[];teamSeasonId?:string;custodian?:string};
export type BatchArticle={id:string;revision:number;body:Inventory};
export type CustodyChoice={id:string;due:string;quantity:number;season:string;teamSeasonId?:string;custodian:string};
export type SeasonChoice={id:string;name:string};
export type BatchChoice={id:string;revision:number;name:string;quantity:number;dates:[string,number][];allocations?:CustodyChoice[];legacyQuantity?:number};
export type BatchSearch={ok:true;articles:BatchChoice[];more:boolean;seasons?:SeasonChoice[]}|{ok:false};
export type BatchError="invalid"|"holder"|"stale"|"stock"|"reason";
const idPattern=/^[\w-]{1,110}$/;
export function holderKind(value:unknown):"people"|"teams"|null{
  if(typeof value!=="string")return null;
  if(value.startsWith("person:")&&idPattern.test(value.slice(7)))return "people";
  if(value.startsWith("team:")&&idPattern.test(value.slice(5)))return "teams";
  return null;
}
export function parseBatch(data:FormData):BatchInput|null{
  const get=(key:string,max:number)=>{
    const values=data.getAll(key);
    if(values.length!==1||typeof values[0]!=="string"||values[0].length>max||values[0].includes("\0"))throw Error();
    return values[0];
  };
  try{
    const holder=get("holder",117),due=get("due",10),note=get("movementNote",300).trim();
    const teamSeasonId=data.has("teamSeasonId")?get("teamSeasonId",110):"";
    const custodian=data.has("custodian")?get("custodian",117):"";
    if((teamSeasonId||custodian)&&(!idPattern.test(teamSeasonId)||holderKind(custodian)!=="people"||holderKind(holder)!=="teams"))return null;
    if(!holderKind(holder))return null;
    const raw:unknown=JSON.parse(get("rows",12000));
    if(!Array.isArray(raw)||!raw.length||raw.length>BATCH_LIMIT)return null;
    const seen=new Set<string>();
    const revisions=new Map<string,number>();
    const rows:BatchRow[]=[];
    for(const row of raw){
      if(!row||typeof row!=="object"||Array.isArray(row)||(Object.keys(row).length!==5&&Object.keys(row).length!==6)||Object.keys(row).some(k=>!["id","revision","quantity","action","returnDue","allocation"].includes(k))||
        typeof row.id!=="string"||!idPattern.test(row.id)||
        !Number.isSafeInteger(row.revision)||row.revision<1||row.revision>=2147483647||
        !Number.isSafeInteger(row.quantity)||row.quantity<1||row.quantity>9999999||
        !["issue","return","broken","missing","handover"].includes(row.action)||
        typeof row.returnDue!=="string"||!(row.returnDue===""||row.returnDue==="undated"||/^\d{4}-\d{2}-\d{2}$/.test(row.returnDue)))return null;
      if(row.allocation!==undefined&&(typeof row.allocation!=="string"||!idPattern.test(row.allocation)||holderKind(holder)!=="teams"||row.action==="issue"||!row.returnDue))return null;
      const key=JSON.stringify([row.id,row.action,row.returnDue,row.allocation??""]);
      if(seen.has(key)||(revisions.has(row.id)&&revisions.get(row.id)!==row.revision))return null;
      seen.add(key);revisions.set(row.id,row.revision);
      rows.push({id:row.id,revision:row.revision,quantity:row.quantity,action:row.action,returnDue:row.returnDue,...(row.allocation?{allocation:row.allocation}:{})});
    }
    const issue=rows[0].action==="issue",handover=rows[0].action==="handover";
    if(rows.some(row=>(row.action==="issue")!==issue||(row.action==="handover")!==handover)||(!issue&&!handover&&due!=="")||rows.some(row=>row.action==="issue"&&row.returnDue)||handover&&(!teamSeasonId||rows.some(row=>!row.returnDue))||(!issue&&!handover&&(teamSeasonId||custodian)))return null;
    return {holder,due,note,rows,...(teamSeasonId?{teamSeasonId,custodian}:{})};
  }catch{return null}
}

// Validate every line before appending a single revision. No partial results.
export function planBatch(input:BatchInput,articles:BatchArticle[],today:string,allocateId:()=>string=()=>{throw Error("Saisonzuordnung fehlt")}):
  {ok:true;entries:{id:string;revision:number;body:Inventory;label:string}[]}|{ok:false;reason:BatchError}{
  if(input.rows.some(row=>row.action==="handover"||requiresReason(row.action))&&!input.note)return {ok:false,reason:"reason"};
  const lookup=new Map(articles.map(a=>[a.id,a]));
  const grouped=new Map<string,BatchRow[]>();
  for(const row of input.rows){
    const group=grouped.get(row.id)??[];
    group.push(row);grouped.set(row.id,group);
  }
  const entries=[];
  for(const [id,rows] of grouped){
    const article=lookup.get(id);
    if(!article||article.body.sample||rows.some(row=>article.revision!==row.revision))return {ok:false,reason:"stale"};
    try{
      // Explicit lots are reconciled first; FIFO balances must not consume a
      // specifically selected lot before its condition has been recorded.
      const ordered=[...rows].sort((a,b)=>Number(Boolean(b.returnDue))-Number(Boolean(a.returnDue)));
      let body=article.body;
      const labels=[];
      for(const row of ordered){
        const custody=input.teamSeasonId&&input.custodian?{id:allocateId(),teamSeasonId:input.teamSeasonId,personId:input.custodian.slice(7)}:undefined;
        if(row.action==="handover"){if(!custody)throw Error("Saisonzuordnung fehlt");body=transferCustody(body,input.holder,row.quantity,row.allocation??"",row.returnDue,input.due,today,input.note,custody);}
        else body=book(body,row.action,row.quantity,input.holder,input.due,today,"",input.note,row.returnDue,row.allocation,custody);
        labels.push((row.action==="handover"?"Übergabe / Saisonwechsel":moves[row.action])+" · "+row.quantity+(row.action==="issue"||row.action==="handover"?" · bis "+input.due:
          row.returnDue==="undated"?" · ohne Frist":row.returnDue?" · Frist "+row.returnDue:""));
      }
      // All conditions for one article become one revision, not a sequence of
      // separately committed mutations. The audit label names each movement.
      entries.push({id,revision:article.revision+1,body,label:labels.join(" + ")+" · Sammelbuchung"});
    }catch{return {ok:false,reason:"stock"}}
  }
  return {ok:true,entries};
}
