"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SceIcon, type SceIconName } from "@/components/design-system/icons/SceIcon";
import { communicationComposeLink, type communicationLinks } from "./workspace-links";

const icons = {
  inbox: "message", mitteilungen: "publish", kampagnen: "communication", zielgruppen: "target-group", tools: "more",
} as const satisfies Record<ReturnType<typeof communicationLinks>[number]["key"] | "tools", SceIconName>;

export function WorkspaceNav({ links, canCompose = false, canDirect = false }: {
  links: ReturnType<typeof communicationLinks>; canCompose?: boolean; canDirect?: boolean;
}) {
  const path = usePathname() ?? "";
  const entries = [...links, { key: "tools" as const, label: "Mehr", href: "/dashboard/communication?view=tools" }];
  const compose = communicationComposeLink(path, canCompose, canDirect);
  return <nav aria-label="Kommunikation" className="flex flex-wrap gap-1 border-b border-[var(--border)] pb-2">
    {entries.map(({ key, label, href }) => {
      const active = key === "tools"
        ? !links.some(link => path === link.href || path.startsWith(link.href + "/"))
        : path === href || path.startsWith(href + "/");
      return <Link key={key} href={href} prefetch={false} aria-current={active ? "page" : undefined}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium hover:bg-[var(--surface-2)] focus-visible:outline-2 aria-[current=page]:bg-[var(--surface-2)] aria-[current=page]:font-semibold sm:gap-2 sm:px-3">
        <SceIcon name={icons[key]} artwork="tulip" size={18} />{label}
      </Link>;
    })}
    {compose && (
      <Link href={compose} prefetch={false}
        className="fca-button-primary inline-flex min-h-11 items-center gap-2 px-3 text-sm sm:ml-auto">
        <SceIcon name="add" artwork="tulip" size={18} />Neue Nachricht
      </Link>
    )}
  </nav>;
}
