import {notFound} from "next/navigation";
import {PageShell} from "@/components/ui/page";
import {ListPagePattern} from "@/components/ui/patterns";
import {requireSponsorRouteAccess} from "@/lib/sponsoring/sponsor-route-access";
import {BillingExample} from "@/components/admin/sponsoring/BillingExample";
import {today} from "@/lib/finance/invoicing/model";
export default async function Example(){
 const access=await requireSponsorRouteAccess();
 if(process.env.VERCEL_ENV!=="preview"||!access.authorization.canManageSponsorData)notFound();
 return <PageShell><ListPagePattern title="Sponsoring · Testablauf" breadcrumbs={[{label:"Sponsoring",href:"/dashboard/sponsoring"},{label:"Simulation"}]}>
 <BillingExample day={today()}/></ListPagePattern></PageShell>;
}