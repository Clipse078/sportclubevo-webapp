import Link from "next/link";
import {notFound} from "next/navigation";
import {prisma} from "@/lib/db/prisma";
import {requireSponsorRouteAccess} from "@/lib/sponsoring/sponsor-route-access";
import {channel,supportsChannel} from "@/lib/sponsoring/studio/model";
import {partners,current,installed,type Edition} from "@/lib/sponsoring/studio/data";
import Studio from "@/components/admin/sponsoring/Studio";
import {today} from "@/lib/finance/invoicing/model";
import {PageShell} from "@/components/ui/page";


export default async function Page({searchParams}:{searchParams:Promise<{channel?:string;sponsor?:string}>}){
 const a=await requireSponsorRouteAccess();
 if(!a.authorization.canManageSponsorData)notFound();
 const {channel:key,sponsor}=await searchParams;
 const c=channel.catch("home").parse(key);
 if(!supportsChannel(a.tenant.key,c))notFound();
 const tenant=a.tenant.id;
 const ready=await installed();
 const [people,history,live,stats]=ready?await Promise.all([
 partners(tenant),
 prisma.$queryRaw<Edition[]>`SELECT version,items,live,cancelled,created FROM "SponsorEdition" WHERE tenant=${tenant} AND channel=${c} ORDER BY version DESC LIMIT 15`,
 current(tenant,c),
 prisma.$queryRaw<{partner:string;views:number;clicks:number}[]>`SELECT partner,sum(views)::int views,sum(clicks)::int clicks FROM "SponsorExposure" WHERE tenant=${tenant} AND channel=${c} AND day>=current_date-29 GROUP BY partner`
 ]):[await partners(tenant),[],null,[]] as const;
 return <PageShell fullWidth>
 <Link href="/dashboard/sponsoring">← Sponsoring</Link>
 <h1 className="my-4 text-3xl font-bold">Sponsoren-Studio</h1>
 {!ready&&<p role="status">Vorschau · Speichern nach der Datenbankmigration verfügbar.</p>}
 <Studio tenantKey={a.tenant.key} key={c+(sponsor??"")} channel={c} focus={sponsor} people={people} ready={ready} day={today()} live={live?.version??0}
 history={history.map(r=>({version:r.version,items:r.items,label:r.cancelled?"Ersetzt":r.live?r.live.toLocaleString("de-CH",{timeZone:"Europe/Zurich"}):"Entwurf"}))} stats={stats.map(s=>({...s}))}/>
 </PageShell>;
}
