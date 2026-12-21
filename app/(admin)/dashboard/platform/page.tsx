import {BankRequests} from "./BankRequests";
import { PageShell, SectionCard } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { resolveWorkspaceContextFromSessionUser } from "@/lib/workspace/workspace-context";

export default async function PlatformDashboardPage() {
  const session = await auth();
  const workspaceContext = resolveWorkspaceContextFromSessionUser(session?.user);

  if (workspaceContext !== "platform") {
    redirect("/dashboard");
  }

  return (
    <PageShell>
      <ListPagePattern
        eyebrow="Platform"
        title="SportClubEvo Platform"
        description="Verwalte Vereine, kommerzielle Abläufe und Plattform-Services von diesem Workspace aus. Operative Club-Module sind hier bewusst nicht verfügbar."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Platform" },
        ]}
      >
      <SectionCard
        title="Plattform verwalten"
        description="Du arbeitest als Plattformadministrator ohne aktiven Verein."
      >
        <p className="text-sm text-[var(--text-2)]">
          Über die Navigation erreichst du Vereine, Verträge, Integrationen, Zugriffsrechte und Betrieb.
        </p>
      </SectionCard>
      {session?.user?.id && <BankRequests userId={session.user.id}/>}
      </ListPagePattern>
    </PageShell>
  );
}
