import { randomUUID } from "node:crypto";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { caseContext, summaries, ticket, getCategories } from "@/lib/discipline/store";
import { compareCorrection, saveCase, saveCategories } from "@/lib/discipline/save";
import { Desk } from "@/lib/discipline/Desk";

export const dynamic = "force-dynamic";

export default async function VorfaelleDisziplinPage({ searchParams }: {
  searchParams: Promise<{ fall?: string; massnahmen?: string }>
}) {
  const [ctx, query] = await Promise.all([caseContext(), searchParams]);
  const id = typeof query.fall === "string" ? query.fall : "";
  const scope=query.massnahmen==="mine"||query.massnahmen==="review"?query.massnahmen:undefined;
  const [rows, selected, config] = await Promise.all([
    id ? [] : summaries(ctx), id ? ticket(ctx, id) : null, getCategories(ctx)
  ]);
  return <PageShell fullWidth>
    <ListPagePattern title="Vorfälle & Disziplin" eyebrow="Verein"
      description="Vertrauliche Fallakten, Massnahmen und Fristen."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vorfälle & Disziplin" }]}>
      <Desk key={[ctx.tenant,ctx.actor,id,selected?.revision,config.version,scope].join(":")} rows={rows} selected={selected} initialScope={scope}
        actor={ctx.actor} reviewers={ctx.reviewers} today={ctx.today} zone={ctx.zone}
        categories={config.categories} configure={saveCategories.bind(null,ctx.tenant,ctx.actor,config.version)}
        compare={selected ? compareCorrection.bind(null,ctx.tenant,ctx.actor,id,selected.revision) : undefined}
        save={saveCase.bind(null, ctx.tenant, ctx.actor, id || randomUUID(), selected?.revision ?? 0)} />
    </ListPagePattern>
  </PageShell>;
}
