import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { KnowledgeDocumentationDirectory } from "@/components/admin/tenant-documentation/KnowledgeDocumentationDirectory";
import { KnowledgeWorkspaceNav } from "@/components/admin/knowledge/KnowledgeWorkspaceNav";
import { DocumentationInitialPageForm } from "@/components/admin/tenant-documentation/DocumentationInitialPageForm";
import { TenantDocumentationUnauthorizedState } from "@/components/admin/tenant-documentation/TenantDocumentationUnauthorizedState";
import { TenantDocumentationWhiteSurface } from "@/components/admin/tenant-documentation/TenantDocumentationWhiteSurface";
import { PageShell } from "@/components/ui/page";
import { prisma } from "@/lib/db/prisma";
import { resolveTenantDocumentationActor } from "@/lib/tenant-documentation/authorization";
import { canInitializeDocumentation, canInitializeExistingEmptySpace, findExistingDefaultSpace, listAccessiblePageTree, type TenantDocumentationTreeNode } from "@/lib/tenant-documentation/page-tree-service";
import { resolveTenantDocumentationHubRouteAccess } from "@/lib/tenant-documentation/route-access";

export default async function TenantDocumentationHubPage() {
  const access = await resolveTenantDocumentationHubRouteAccess();
  if (access.kind === "unauthenticated") redirect("/login");
  if (access.kind === "forbidden" || access.kind === "no_tenant_context") {
    return <PageShell><TenantDocumentationUnauthorizedState reason={access.kind} /></PageShell>;
  }
  const { tenantId, actorUserId, permissionKeys } = access;
  const actor = await resolveTenantDocumentationActor({ tenantId, userId: actorUserId, permissionKeys });
  const defaultSpace = await findExistingDefaultSpace(tenantId);
  const others = await prisma.tenantDocumentationSpace.findMany({
    where: { tenantId, ...(defaultSpace ? { id: { not: defaultSpace.id } } : {}) },
    orderBy: [{ title: "asc" }, { id: "asc" }], select: { id: true }, take: 51,
  });
  const spaces = [...(defaultSpace ? [defaultSpace] : []), ...others.slice(0, 50)];
  const trees: TenantDocumentationTreeNode[][] = [];
  // Limit database concurrency and never send inaccessible space names or counts.
  for (let i = 0; i < spaces.length; i += 4) {
    trees.push(...await Promise.all(spaces.slice(i, i + 4).map(space => listAccessiblePageTree(actor, space.id))));
  }
  const pages = trees.flatMap(tree => {
    const result: { id: string; title: string; path: string }[] = [];
    function walk(nodes: TenantDocumentationTreeNode[], path: string) {
      for (const node of nodes) {
        if (!node.canView) continue;
        result.push({id: node.id, title: node.title, path});
        walk(node.children, path ? path + " › " + node.title : node.title);
      }
    }
    walk(tree, "");
    return result;
  });
  const incomplete = others.length > 50;
  const canSetup = pages.length === 0 && !incomplete && actorUserId === access.session.user.id && canInitializeDocumentation(actor)
    && (!defaultSpace || await canInitializeExistingEmptySpace(actor, defaultSpace.id));
  const knowledgeNav = await KnowledgeWorkspaceNav({ active: "documentation", permissionKeys });
  return (
    <PageShell fullWidth>
      <TenantDocumentationWhiteSurface>
        {knowledgeNav}
        {pages.length > 0 ? <KnowledgeDocumentationDirectory pages={pages} incomplete={incomplete} /> : <section className="mx-auto mt-6 max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center sm:px-8">
          <BookOpen size={28} className="mx-auto mb-4 text-[var(--sce-primary)]" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Dokumentation</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--text-2)]">{incomplete ? "Die Übersicht konnte nicht vollständig geladen werden." : "Keine zugängliche Seite vorhanden."}</p>
          {canSetup ? <DocumentationInitialPageForm /> : <p className="mt-2 text-sm text-[var(--text-2)]">Wenden Sie sich bei Fragen an die Club-Administration.</p>}
        </section>}
      </TenantDocumentationWhiteSurface>
    </PageShell>
  );
}

