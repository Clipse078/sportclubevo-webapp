"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

/**
 * components/infoboard/v2/InboardCard.tsx
 *
 * Overview card for a single Infoboard with a live route preview.
 */

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  MoreHorizontal,
  Copy,
  Trash2,
  Power,
  PowerOff,
} from "lucide-react";
import type { InfoboardListItem } from "@/lib/infoboard/types";
import {
  STATUS_META,
  TEMPLATE_LABELS,
  infoboardKioskUrl,
} from "@/lib/infoboard/types";
import { SceOverflowMenu, SceOverflowMenuItem, SceOverflowMenuDivider } from "@/components/sce/actions/SceOverflowMenu";
import { InboardRoutePreview } from "./InboardRoutePreview";

type InboardCardProps = {
  board: InfoboardListItem;
  onDuplicate: (id: string) => Promise<void>;
  onDelete?: (id: string, name: string) => void;
  onToggleStatus: (id: string, currentStatus: string) => Promise<void>;
};

export function InboardCard({
  board,
  onDuplicate,
  onDelete,
  onToggleStatus,
}: InboardCardProps) {
  const router = useRouter();
  const menuRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copying, setCopying] = useState(false);

  const statusMeta = STATUS_META[board.status] ?? {
    label: board.status,
    color: "gray",
  };
  const templateLabel = TEMPLATE_LABELS[board.templateType] ?? board.templateType;
  const kioskUrl = infoboardKioskUrl(board.slug);
  const isActive = board.status === "ACTIVE";

  const statusBadgeClass =
    statusMeta.color === "green"
      ? "bg-emerald-500/10 text-emerald-800 border border-emerald-500/20"
      : statusMeta.color === "amber"
        ? "bg-amber-400/10 text-amber-800 border border-amber-400/20"
        : "bg-[var(--surface-3)] text-[var(--muted)] border border-[var(--border)]";

  const statusDotClass =
    statusMeta.color === "green"
      ? "bg-emerald-500"
      : statusMeta.color === "amber"
        ? "bg-amber-400"
        : "bg-[var(--muted)]";

  async function handleCopyUrl() {
    setCopying(true);
    try {
      const fullUrl = `${window.location.origin}${kioskUrl}`;
      await navigator.clipboard.writeText(fullUrl);
    } finally {
      setTimeout(() => setCopying(false), 1500);
    }
    setMenuOpen(false);
  }

  return (
    <article className="relative flex min-w-0 flex-col [overflow-wrap:anywhere] rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden transition-shadow hover:shadow-md">
      {/* Live 16:9 preview — dominant visual element */}
      {isActive ? (
        <Link
          href={kioskUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group block shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] focus-visible:ring-offset-2"
          aria-label={`${board.name} öffnen`}
        >
          <InboardRoutePreview route={kioskUrl} title={`${board.name} Vorschau`} />
        </Link>
      ) : (
        <div
          className="relative shrink-0 flex items-center justify-center bg-[var(--surface-3)] text-[var(--muted)]"
          style={{ aspectRatio: "16 / 9" }}
          data-testid="inboard-inactive-preview"
        >
          <p className="px-4 text-center text-[0.75rem]">
            Live-Vorschau nur für aktive Infoboards verfügbar
          </p>
        </div>
      )}

      {/* Card body */}
      <div className="flex flex-col flex-1 p-4 gap-3">
        <div className="space-y-1.5">
          <h3 className="text-[0.95rem] font-semibold text-[var(--foreground)] leading-snug">
            {board.name}
          </h3>
          <p className="text-[0.75rem] text-[var(--text-2)]">{templateLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${statusBadgeClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${statusDotClass}`}
            />
            {statusMeta.label}
          </span>
          <code className="min-w-0 max-w-full rounded-lg bg-[var(--surface-2)] px-2 py-1 font-mono text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">
            {kioskUrl}
          </code>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {isActive && <Link
            href={kioskUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="fca-button-secondary inline-flex min-h-11 items-center gap-1.5 px-2.5 py-2 text-sm"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            Öffnen
          </Link>}
          <Link
            href={`/dashboard/infoboard/${board.id}`}
            aria-label={`Bearbeiten · ${board.name}`}
            className="fca-button-primary inline-flex min-h-11 items-center gap-1.5 px-2.5 py-2 text-sm"
          >
            <ProductDomainSceIcon name="settings" size={12} className="h-3 w-3" />
            Bearbeiten
          </Link>

          <div className="ml-auto [&>button]:min-h-11 [&>button]:min-w-11">
            <SceOverflowMenu
              open={menuOpen}
              onOpenChange={setMenuOpen}
              anchorRef={menuRef}
              triggerLabel={`Mehr Optionen · ${board.name}`}
              menuLabel={`Aktionen für ${board.name}`}
              triggerIcon={<MoreHorizontal className="size-5" aria-hidden />}
            >
              <SceOverflowMenuItem icon={<Copy size={16} />} label={copying ? "Kopiert!" : "URL kopieren"}
                onSelect={() => { void handleCopyUrl(); }} />
              <SceOverflowMenuItem icon={<Copy size={16} />} label="Duplizieren"
                onSelect={async () => {
                  setMenuOpen(false);
                  await onDuplicate(board.id);
                  router.refresh();
                }} />
              <SceOverflowMenuDivider />
              <SceOverflowMenuItem icon={isActive ? <PowerOff size={16} /> : <Power size={16} />}
                label={isActive ? "Deaktivieren" : board.status === "DRAFT" ? "Freigabe prüfen" : "Aktivieren"}
                onSelect={async () => {
                  setMenuOpen(false);
                  if (board.status === "DRAFT") {
                    router.push(`/dashboard/infoboard/${board.id}`);
                    return;
                  }
                  await onToggleStatus(board.id, board.status);
                  router.refresh();
                }} />
              {onDelete && (
                <>
                  <SceOverflowMenuDivider />
                  <SceOverflowMenuItem destructive label="Endgültig löschen" icon={<Trash2 size={16} />}
                    onSelect={() => {
                      setMenuOpen(false);
                      onDelete(board.id, board.name);
                    }} />
                </>
              )}
            </SceOverflowMenu>
          </div>
        </div>
      </div>
    </article>
  );
}
