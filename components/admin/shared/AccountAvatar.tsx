"use client";

import Image from "next/image";
import { useState } from "react";

type AccountAvatarProps = {
  imageUrl?: string | null;
  initials: string;
  size: keyof typeof sizes;
};

const sizes = {
  20: "size-5 text-[0.5625rem]",
  24: "size-6 text-[0.625rem]",
  32: "size-8 text-xs",
  36: "size-9 text-xs",
  44: "size-11 text-sm",
  56: "size-14 text-lg",
  64: "size-16 text-xl",
  28: "size-7 text-[0.7rem]",
  40: "size-10 text-sm",
  48: "size-12 text-base",
  96: "size-24 text-3xl",
  80: "size-20 text-2xl",
};

/** Decorative portrait. The surrounding control or adjacent text provides the name. */
export function AccountAvatar({ imageUrl, initials, size }: AccountAvatarProps) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-[var(--sce-account-avatar-fallback,var(--sce-color-accent-primary))] font-semibold text-white ${sizes[size]}`}>
      {imageUrl ? (
        <Portrait key={imageUrl} src={imageUrl} size={size} fallback={initials} />
      ) : initials}
    </span>
  );
}

// A new URL gets its own error state, even after a previous request failed.
function Portrait({ src, size, fallback }: { src: string; size: number; fallback: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? fallback : (
    <Image src={src} alt="" width={size} height={size} unoptimized draggable={false}
      className="size-full bg-[var(--sce-surface-standard)] object-cover" onError={() => setFailed(true)} />
  );
}
