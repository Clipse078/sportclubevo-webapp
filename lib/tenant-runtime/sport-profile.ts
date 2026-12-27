import type { Session } from "next-auth";

export const SPORT_CATEGORIES = [
  "FOOTBALL", "BASKETBALL", "VOLLEYBALL", "HOCKEY",
  "HANDBALL", "TENNIS", "MULTISPORT", "OTHER",
] as const;

export type TenantSportCategory = (typeof SPORT_CATEGORIES)[number];

export const SPORT_CATEGORY_LABELS: Record<TenantSportCategory, string> = {
  FOOTBALL: "Fussball",
  BASKETBALL: "Basketball",
  VOLLEYBALL: "Volleyball",
  HOCKEY: "Hockey",
  HANDBALL: "Handball",
  TENNIS: "Tennis",
  MULTISPORT: "Mehrspartenverein",
  OTHER: "Andere",
};

export function knownTenantSport(value: string | null): TenantSportCategory | null {
  const normalized = value?.trim().toUpperCase();
  return SPORT_CATEGORIES.find(category => category === normalized) ?? null;
}

export const SPORT_CATEGORY_OPTIONS = SPORT_CATEGORIES.map(value => ({
  value,
  label: SPORT_CATEGORY_LABELS[value],
}));


export function ownSportProfileActor(user: Session["user"] | undefined) {
  if (!user?.id || !user.activeTenantId || user.isImpersonating ||
      (user.effectiveUserId && user.effectiveUserId !== user.id) ||
      (user.actorUserId && user.actorUserId !== user.id)) return null;
  return { userId: user.id, tenantId: user.activeTenantId };
}
