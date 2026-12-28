import Link from "next/link";
import { BookOpen, FolderClosed } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { hasTenantDocumentationModuleView } from "@/lib/tenant-documentation/tenant-documentation-route-permissions";
import { SCE_CONTEXT_TABS_NAV_CLASS, sceContextTabClassName } from "@/lib/design-system/sce-context-tabs-foundation";

/** Both destinations remain separately permission-gated; no implicit access or prefetch. */
export async function KnowledgeWorkspaceNav({ active, permissionKeys }: {
  active: "files" | "documentation";
  permissionKeys: readonly string[];
}) {
  const files = permissionKeys.includes(PERMISSIONS.WORKSPACE_VIEW) || permissionKeys.includes(PERMISSIONS.WORKSPACE_MANAGE);
  if (!files || !hasTenantDocumentationModuleView(permissionKeys)) return null;
  const t = await getTranslations("Workspace.knowledge");
  const entries = [
    { key: "files", href: "/dashboard/workspace", Icon: FolderClosed },
    { key: "documentation", href: "/dashboard/dokumentation", Icon: BookOpen },
  ] as const;
  return (
    <nav aria-label={t("label")} className={SCE_CONTEXT_TABS_NAV_CLASS + " flex-wrap"}>
      {entries.map(({ key, href, Icon }) => (
        <Link key={key} href={href} prefetch={false} aria-current={active === key ? "page" : undefined}
          className={sceContextTabClassName(active === key) + " gap-2"}>
          <Icon size={17} aria-hidden="true" />{t(key)}
        </Link>
      ))}
    </nav>
  );
}
