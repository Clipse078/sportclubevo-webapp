import { AccountAvatar } from "@/components/admin/shared/AccountAvatar";

type Props = {
  name: string;
  imageUrl?: string | null;
  size?: 20 | 24 | 28 | 32 | 36 | 40 | 44 | 48 | 56 | 64 | 80 | 96;
};

/** Pair with a visible name or an accessible label on the enclosing control. */
export function PersonAvatar({ name, imageUrl, size = 32 }: Props) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = [parts[0], parts.length > 1 ? parts.at(-1) : undefined]
    .map(part => Array.from(part ?? "")[0] ?? "").join("").toUpperCase();
  const src = imageUrl?.trim();
  const safe = src && /^(?:https:\/\/|\/(?![\/\\]))/i.test(src) ? src : null;
  return <AccountAvatar size={size} initials={initials || "?"} imageUrl={safe} />;
}
