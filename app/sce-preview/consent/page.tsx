import {ConsentClubFrame} from "@/components/consent/ConsentClubFrame";
import type {Metadata} from "next";
import {ConsentFormPreview} from "@/components/consent/ConsentFormPreview";
export const metadata:Metadata={title:"Consent form preview",robots:{index:false,follow:false},referrer:"no-referrer"};
/** Synthetic component preview only. No real consent collection or external delivery. */
export default function ConsentPreviewPage(){
 return <main className="relative z-10 min-h-screen w-full"><ConsentClubFrame><ConsentFormPreview/></ConsentClubFrame></main>;
}
