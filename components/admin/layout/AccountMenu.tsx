"use client";

import { AccountAvatar } from "@/components/admin/shared/AccountAvatar";
import { accountInitials } from "@/lib/people/identity";
import Link from "@/components/sce/navigation/IntentLink";
import { useRef, useState } from "react";
import { LogOut, UserCircle2 } from "lucide-react";
import SignOutForm from "@/components/admin/layout/SignOutForm";
import { cn } from "@/lib/cn";

import { HeaderPopover, warmPopover } from "./HeaderPopover";

type AccountMenuProps = {
  firstName: string;
  lastName: string;
  email: string;
  imageUrl?: string | null;
};

export default function AccountMenu({
  firstName,
  lastName,
  email,
  imageUrl,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const initials = accountInitials(firstName, lastName);
  const fullName = `${firstName} ${lastName}`.trim();

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onPointerEnter={warmPopover}
        onFocus={warmPopover}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
          "text-[0.7rem] font-bold text-white select-none overflow-hidden",
          "transition-[opacity,box-shadow] duration-[120ms]",
          "hover:opacity-90",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--header-bg)]",
          open && "ring-2 ring-[var(--sce-primary)] ring-offset-1 ring-offset-[var(--header-bg)]",
        )}
        aria-label="Konto-Menü"
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <AccountAvatar imageUrl={imageUrl} initials={initials} size={28} />
      </button>

      {open && <HeaderPopover
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        role="dialog"
        matchAnchorWidth={false}
        maxHeight={320}
        className="sce-account-menu w-72 max-w-[calc(100vw-2rem)] p-0"
      >
        <div className="flex items-center gap-3 px-4 py-3">
          <AccountAvatar imageUrl={imageUrl} initials={initials} size={40} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--foreground)]" title={fullName}>
              {fullName}
            </p>
            <p className="mt-0.5 truncate text-xs text-[var(--text-2)]" title={email}>{email}</p>
          </div>
        </div>

        <div className="border-t border-[var(--border)]" />

        <Link
          href="/dashboard/account"
          onClick={() => setOpen(false)}
          className={cn(
            "flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-[var(--text-2)]",
            "no-underline transition-colors duration-[120ms]",
            "hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]",
            "focus-visible:outline-none focus-visible:bg-[var(--surface-2)]",
          )}
        >
          <UserCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          Mein Konto
        </Link>

        <div className="border-t border-[var(--border)]" />

        <SignOutForm>
          <button
            type="submit"
            className={cn(
              "flex w-full items-center gap-2.5 px-4 py-2.5 text-sm",
              "text-[var(--text-2)] transition-colors duration-[120ms]",
              "hover:bg-[var(--sce-danger-light)] hover:text-[var(--sce-danger)]",
              "focus-visible:outline-none focus-visible:bg-[var(--sce-danger-light)]",
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            Abmelden
          </button>
        </SignOutForm>
      </HeaderPopover>}
    </>
  );
}
