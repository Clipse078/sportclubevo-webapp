import { randomUUID } from "node:crypto";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { caseContext, summaries, ticket } from "@/lib/discipline/store";
import { saveCase } from "@/lib/discipline/save";
import { Desk } from "@/lib/discipline/Desk";

export const dynamic = "force-dynamic";

export default async function VorfaelleDisziplinPage({ searchParams }: {
  searchParams: Promise<{ fall?: string }>
}) {
  const [ctx, query] = await Promise.all([caseContext(), searchParams]);
  const id = typeof query.fall === "string" ? query.fall : "";
  const [rows, selected] = await Promise.all([summaries(ctx), id ? ticket(ctx, id) : null]);
  return <PageShell fullWidth>
    <ListPagePattern title="Vorfälle & Disziplin" eyebrow="Verein"
      description="Vertrauliche Fallakten, Massnahmen und Fristen."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vorfälle & Disziplin" }]}>
      <Desk key={[ctx.tenant,ctx.actor,id,selected?.revision].join(":")} rows={rows} selected={selected}
        actor={ctx.actor} reviewers={ctx.reviewers} today={ctx.today} zone={ctx.zone}
        save={saveCase.bind(null, ctx.tenant, ctx.actor, id || randomUUID(), selected?.revision ?? 0)} />
    </ListPagePattern>
  </PageShell>;
}
