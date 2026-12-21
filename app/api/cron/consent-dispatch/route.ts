import {processDispatch} from "@/lib/consent/dispatch-worker";
import {timingSafeEqual} from "node:crypto";
import {isExternalSideEffectConfigured} from "@/lib/server/external-side-effect-policy";
export const dynamic="force-dynamic";
export const maxDuration=120;
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET?.trim();
 const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(request.headers.get("authorization")??"");
 if(!secret||process.env.VERCEL_ENV!=="production"||!isExternalSideEffectConfigured("cron",["CRON_SECRET"])||expected.length!==actual.length||!timingSafeEqual(expected,actual))return Response.json({error:"Unauthorized"},{status:401});
 return Response.json(await processDispatch());
}
