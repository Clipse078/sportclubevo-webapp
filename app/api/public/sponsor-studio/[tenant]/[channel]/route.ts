import {prisma} from "@/lib/db/prisma";
import {published} from "@/lib/sponsoring/studio/data";
import {channel} from "@/lib/sponsoring/studio/model";
import {today} from "@/lib/finance/invoicing/model";
import {z} from "zod";
type Context={params:Promise<{tenant:string;channel:string}>};
export async function GET(_req:Request,ctx:Context){
 const p=await ctx.params;
 const c=channel.safeParse(p.channel);
 if(!c.success)return new Response(null,{status:404});
 const result=await published(p.tenant,c.data);
 if(!result)return new Response(null,{status:404});
 return Response.json({version:result.version,items:result.items},{headers:{"Cache-Control":"public, max-age=15, s-maxage=30"}});
}
export async function POST(req:Request,ctx:Context){
 const p=await ctx.params;
 const token=process.env.SPONSOR_REPORT_TOKEN;
 if(!token||p.tenant!==process.env.SPONSOR_REPORT_TENANT||req.headers.get("authorization")!=="Bearer "+token)return new Response(null,{status:403});
 const c=channel.safeParse(p.channel);
 const body=z.object({id:z.string().max(128),event:z.enum(["view","click"])}).safeParse(await req.json().catch(()=>null));
 if(!body.success||!c.success)return new Response(null,{status:400});
 const result=await published(p.tenant,c.data);
 if(!result?.items.some(x=>x.id===body.data.id))return new Response(null,{status:404});
 const click=Number(body.data.event==="click");
 await prisma.$executeRaw`INSERT INTO "SponsorExposure" (tenant,channel,partner,day,views,clicks)
 VALUES (${result.tenant},${c.data},${body.data.id},${today()}::date,${1-click}::int,${click}::int)
 ON CONFLICT (tenant,channel,day,partner) DO UPDATE SET views="SponsorExposure".views+excluded.views, clicks="SponsorExposure".clicks+excluded.clicks`;
 return new Response(null,{status:204});
}
