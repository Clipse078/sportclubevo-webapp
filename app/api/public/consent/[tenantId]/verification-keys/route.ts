import {handleSyntheticConsentVerificationKeys} from "@/lib/consent/verification-keys";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{tenantId:string}>}){
 const {tenantId}=await params;return handleSyntheticConsentVerificationKeys(request,tenantId);
}
