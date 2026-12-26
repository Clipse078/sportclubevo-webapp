"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, Send, Megaphone, UsersRound, Ellipsis } from "lucide-react";
import type { communicationLinks } from "./workspace-links";

const icons = { inbox: Inbox, mitteilungen: Send, kampagnen: Megaphone, zielgruppen: UsersRound, tools: Ellipsis };

export function WorkspaceNav({ links }: { links: ReturnType<typeof communicationLinks> }) {
  const path = usePathname() ?? "";
  const entries = [...links, { key: "tools" as const, label: "Mehr", href: "/dashboard/communication?view=tools" }];
  return <nav aria-label="Kommunikation" className="flex flex-wrap gap-1 border-b border-[var(--border)] pb-2">
    {entries.map(({ key, label, href }) => {
      const Icon = icons[key];
      const active = key === "tools"
        ? !links.some(link => path === link.href || path.startsWith(link.href + "/"))
        : path === href || path.startsWith(href + "/");
      return <Link key={key} href={href} prefetch={false} aria-current={active ? "page" : undefined}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-[var(--surface-2)] focus-visible:outline-2 aria-[current=page]:bg-orange-50 aria-[current=page]:text-orange-950">
        <Icon size={18} aria-hidden="true" />{label}
      </Link>;
    })}
  </nav>;
}
