"use client";

import Link from "@/components/sce/navigation/IntentLink";
import type { ReactNode } from "react";
import { useState } from "react";
import { NavDestinationSceIcon } from "@/components/nav/NavDestinationSceIcon";
import {
  getQuickAccessNavItemKey,
  getQuickAccessSceIconName,
} from "@/lib/nav/nav-destination-sce-icons";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import SceWorkspaceSectionShell from "@/components/sce/workspace/SceWorkspaceSectionShell";
import { SCE_WORKSPACE_RECORD_ROW_CLASS } from "@/lib/sce/sce-workspace-surface-styles";
import {
  QuickAccessCustomizer,
  type QuickAccessCustomizeEntry,
} from "./QuickAccessCustomizer";

export type PersonalQuickAccessItem = QuickAccessCustomizeEntry;

type Props = {
  initialItems: PersonalQuickAccessItem[];
  initialActiveKeys: string[];
  customizeCatalog: QuickAccessCustomizeEntry[];
  maxPins: number;
  /** Canonical global + Erstellen (SceActivityCreateMenu) — not a parallel create shortcut. */
  createMenu?: ReactNode;
  className?: string;
};

export function PersonalQuickAccess({
  initialItems,
  initialActiveKeys,
  customizeCatalog,
  maxPins,
  createMenu,
  className,
}: Props) {
  const t = useTranslations("PersonalDashboard.quickAccess");
  const [items, setItems] = useState(initialItems);
  const [activeKeys, setActiveKeys] = useState(initialActiveKeys);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const navigationItems = items.filter((item) => item.kind === "navigate");

  if (navigationItems.length === 0 && !createMenu && customizeCatalog.length === 0) {
    return null;
  }

  const customizeControl = (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="min-h-11 px-3 text-sm"
      onClick={() => setCustomizeOpen(true)}
      data-testid="personal-quick-access-customize"
    >
      {t("customize")}
    </Button>
  );

  return (
    <SceWorkspaceSectionShell
      title={t("title")}
      headerAside={customizeControl}
      testId="personal-quick-access"
      bodyClassName="p-3 sm:p-5"
    >
      <div
        className={cn("grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] sm:grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))]", className)}
        aria-label={t("sectionAria")}
      >
        {navigationItems.map((item) => {
          const sceIconName = getQuickAccessSceIconName(item.key);
          return (
            <Link
              key={item.key}
              href={item.href}
              className={cn(
                SCE_WORKSPACE_RECORD_ROW_CLASS,
                "flex min-h-12 min-w-0 items-center gap-2 px-1 no-underline sm:px-3",
              )}
            >
              <div className="flex min-w-0 flex-1 flex-col items-center gap-1 py-1 text-center sm:flex-row sm:gap-2.5 sm:py-0 sm:text-left">
                {sceIconName ? (
                  <span className="inline-flex shrink-0 text-[var(--sce-primary)]" aria-hidden>
                    <NavDestinationSceIcon
                      navItemKey={getQuickAccessNavItemKey(item.key) ?? ""}
                      size={20}
                    />
                  </span>
                ) : null}
                <span className="text-[0.8125rem] sm:text-sm font-semibold text-[var(--foreground)] hyphens-auto [overflow-wrap:anywhere]">
                  {item.label}
                </span>
              </div>
            </Link>
          );
        })}
        {createMenu ? (
          <div className="col-span-full" data-testid="personal-quick-access-create">
            {createMenu}
          </div>
        ) : null}
      </div>

      <QuickAccessCustomizer
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        initialPinnedKeys={activeKeys}
        catalog={customizeCatalog.filter((entry) => entry.kind === "navigate")}
        maxPins={maxPins}
        onSaved={({ items: nextItems, activeKeys: nextKeys }) => {
          setItems(nextItems.filter((entry) => entry.kind === "navigate"));
          setActiveKeys(nextKeys);
        }}
      />
    </SceWorkspaceSectionShell>
  );
}