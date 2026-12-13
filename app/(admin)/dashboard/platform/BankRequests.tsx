import {auth} from "@/auth";
import {prisma} from "@/lib/db/prisma";
import {clubState} from "@/lib/finance/invoicing/pilot-labels";
import {resolveWorkspaceContextFromSessionUser} from "@/lib/workspace/workspace-context";
import {canReviewBanking,pilotBank,reviewPilot} from "@/lib/finance/invoicing/bank-onboarding";
import {providersForTenant} from "@/lib/finance/invoicing/blink";
import {revalidatePath} from "next/cache";
import {SectionCard} from "@/components/ui/page";

async function review(data:FormData){
  "use server";
  const user=(await auth())?.user;
  if(!user?.id || resolveWorkspaceContextFromSessionUser(user)!=="platform") throw Error("Kein Zugriff");
  await reviewPilot(prisma,user.id,String(data.get("tenant")),String(data.get("state")),String(data.get("version")));
  revalidatePath("/dashboard/platform");
}

export async function BankRequests({userId}:{userId:string}){
  if(!await canReviewBanking(prisma,userId))return null;
  const requests=await prisma.clubBankOnboarding.findMany({
    where:{bank:pilotBank,state:{not:"CANCELLED"},tenant:{status:"ACTIVE"}},
    select:{state:true,updatedAt:true,createdAt:true,tenantId:true,tenant:{select:{name:true}}},
    orderBy:{createdAt:"asc"},
  });
  return <SectionCard title="Bankanbindung · Raiffeisen" description="Die Prüfung ändert nur den Status der Anfrage. Die Bankfreigabe erteilt der Verein separat.">
    {!requests.length && <p>Keine offenen Anfragen.</p>}
    {requests.map(r=>{
      const available=providersForTenant(r.tenantId).some(p=>p.institution===pilotBank);
      return <form key={r.tenantId} action={review} className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
        <input type="hidden" name="tenant" value={r.tenantId}/>
        <input type="hidden" name="version" value={r.updatedAt.toISOString()}/>
        <input type="hidden" name="state" value={r.state}/>
        <div><strong>{r.tenant.name}</strong>
          <p>{r.createdAt.toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"})} · {available ? "Für Verein verfügbar" : clubState[r.state as keyof typeof clubState]}</p>
        </div>
        {!available && <button className="sce-link-primary" type="submit">{r.state==="REQUESTED"?"Prüfung starten":r.state==="REVIEW"?"Warten auf Bank":"Prüfung fortsetzen"}</button>}
      </form>;
    })}
  </SectionCard>;
}
