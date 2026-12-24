import "server-only";
import {isExternalSideEffectConfigured} from "@/lib/server/external-side-effect-policy";

type RecordEntry={type:string;name:string;value:string;priority?:number;record:string};
type Domain={id:string;name:string;records?:RecordEntry[]};

// Caller must establish current tenant ownership first. Never accept a provider
// ID, DNS destination, redirect or provider credential from a browser.
export async function prepareSendingDomain(domain:string) {
  const key=process.env.SCE_RESEND_DOMAIN_KEY;
  if (!key || !isExternalSideEffectConfigured("resend",["SCE_RESEND_DOMAIN_KEY"]) ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) return {state:"PROVIDER"};
  async function call(path:string,body?:object) {
    const result=await fetch("https://api.resend.com/domains"+path,{
      method:body?"POST":"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(7000),
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined,
    });
    if (!result.ok) throw new Error("Provider unavailable");
    return result.json();
  }
  try {
    let after="";
    let match:Domain|undefined;
    for(let page=0;page<100;page++) {
      const list=await call("?limit=100"+after) as {data:Domain[];has_more:boolean};
      match=list.data.find(item=>item.name===domain);
      if (match || list.has_more===false) break;
      const cursor=list.data.at(-1)?.id;
      if (!cursor || page===99) return {state:"PROVIDER"};
      after="&after="+encodeURIComponent(cursor);
    }
    if (match && !/^[a-f0-9-]{36}$/i.test(match.id)) return {state:"PROVIDER"};
    const item:Domain=match ? await call("/"+match.id) : await call("",{
      name:domain,region:"eu-west-1",open_tracking:false,click_tracking:false,
      capabilities:{sending:"enabled",receiving:"disabled"},
    });
    if (item.name!==domain || !Array.isArray(item.records)) return {state:"PROVIDER"};
    const records=item.records.filter(r=>
      (r.record==="DKIM" && r.type==="TXT" && r.name==="resend._domainkey") ||
      (r.record==="SPF" && ["TXT","MX"].includes(r.type) && r.name==="send")
    ).map(r=>({type:r.type,name:r.name+"."+domain,value:r.value,priority:r.priority}));
    if (!records.length) return {state:"PROVIDER"};
    if (match) await call("/"+match.id+"/verify",{}).catch(()=>null);
    return {state:"RECORDS",records};
  } catch {return {state:"PROVIDER"};}
}
