import {handleConfiguredConsentRoute} from "@/lib/consent/public-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{tenantId:string}>}){
 const {tenantId}=await params;return handleConfiguredConsentRoute(request,tenantId);
}
