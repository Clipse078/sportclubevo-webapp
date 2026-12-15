import type {Metadata} from "next";
import {ConsentInvitationEntry} from "@/components/consent/ConsentInvitationEntry";
export const metadata:Metadata={title:"Erklärung und Medienfreigaben",robots:{index:false,follow:false},referrer:"no-referrer"};
export const dynamic="force-dynamic";
/** Public account-free entry. Live collection remains disabled; API runtime defaults to unavailable. */
export default async function ConsentInvitationPage({params}:{params:Promise<{tenantId:string}>}){
 const {tenantId}=await params;
 return <main data-sce-theme="white" className="sce-light-page sce-warm-layout min-h-screen"><ConsentInvitationEntry key={tenantId} tenantId={tenantId}/></main>;
}
