"use client";

import { useCallback, useState } from "react";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { cn } from "@/lib/cn";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { resolveClubIdentityEffectiveLogoUrl } from "@/lib/sporting-activity-design/club-identity";
import type { SportingActivityDensity } from "@/lib/sporting-activity-design/density";

export type ClubCrestVisualSize = SportingActivityDensity | "detail" | "micro" | "board";

/** Square layout bounds — real logos use object-contain inside (not circular pills). */
const BOUNDS_CLASSES: Record<ClubCrestVisualSize, string> = {
  micro: "h-[1.125rem] w-[1.125rem]",
  compact: "h-8 w-8",
  board: "h-9 w-9",
  planner: "h-12 w-12",
  management: "h-10 w-10",
  detail: "h-[5rem] w-[5rem]",
};

const FALLBACK_SIZE_CLASSES: Record<ClubCrestVisualSize, string> = {
  micro: "h-[1.125rem] w-[1.125rem] text-[0.4375rem]",
  compact: "h-8 w-8 text-[0.5625rem]",
  board: "h-9 w-9 text-[0.5625rem]",
  planner: "h-12 w-12 text-[0.75rem]",
  management: "h-10 w-10 text-[0.625rem]",
  detail: "h-[5rem] w-[5rem] text-[0.875rem]",
};

const ICON_SIZE = {
  micro: 12,
  compact: 12,
  board: 16,
  planner: 24,
  management: 16,
  detail: 32,
} as const;

export type ClubCrestProps = {
  identity: ClubIdentity;
  density?: ClubCrestVisualSize;
  /** When true, crest is redundant with adjacent visible club name text. */
  decorative?: boolean;
  className?: string;
  emphasized?: boolean;
};

function ClubCrestFallback({
  identity,
  density,
  className,
  emphasized,
  decorative,
}: ClubCrestProps) {
  const sizeClass = FALLBACK_SIZE_CLASSES[density ?? "management"];
  const containerClassName = cn(
    sizeClass,
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-sm border border-dashed font-medium normal-case",
    emphasized
      ? "border-[var(--border-strong)] text-[var(--text-2)]"
      : "border-[var(--border)] bg-[var(--surface)]/40 text-[var(--muted)]",
    "[[data-sce-theme=white]_&]:bg-linear-to-br from-[var(--surface)] to-[var(--surface-3)] forced-colors:bg-none!",
    className,
  );
  const accessibility = decorative
    ? { "aria-hidden": true as const }
    : { role: "img", "aria-label": identity.displayName, title: identity.displayName };

  if (identity.fallbackIdentity.kind === "initials") {
    return (
      <span
        {...accessibility}
        className={containerClassName}
        data-testid="club-crest-fallback-initials"
      >
        {density === "micro"
          ? Array.from(identity.fallbackIdentity.label).slice(0, 2).join("")
          : identity.fallbackIdentity.label}
      </span>
    );
  }

  return (
    <span
      {...accessibility}
      className={containerClassName}
      data-testid="club-crest-fallback-icon"
    >
      <ProductDomainSceIcon
        name="club"
        size={ICON_SIZE[density ?? "management"]}
      />
    </span>
  );
}

/** Keep error state local to a single URL when a fixture changes teams. */
function CrestImage({ logoUrl, ...props }: ClubCrestProps & { logoUrl: string }) {
  const { identity, density = "management", decorative, className } = props;
  const [failed, setFailed] = useState(false);
  const inspectImage = useCallback((image: HTMLImageElement | null) => {
    // A cached failure can precede hydration and never fire another error.
    if (image?.complete && image.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) return <ClubCrestFallback {...props} />;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        BOUNDS_CLASSES[density],
        className,
      )}
      data-testid="club-crest-bounds"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tenant/provider crest URLs */}
      <img
        ref={inspectImage}
        src={logoUrl}
        alt={decorative ? "" : identity.displayName}
        aria-hidden={decorative ? true : undefined}
        title={decorative ? undefined : identity.displayName}
        onError={() => setFailed(true)}
        className="max-h-full max-w-full object-contain"
        data-testid="club-crest-image"
      />
    </span>
  );
}

/** Real crests keep their original artwork and natural aspect ratio. */
export function ClubCrest(props: ClubCrestProps) {
  const logoUrl = resolveClubIdentityEffectiveLogoUrl(props.identity);
  return logoUrl ? (
    <CrestImage key={logoUrl} logoUrl={logoUrl} {...props} />
  ) : (
    <ClubCrestFallback {...props} />
  );
}
