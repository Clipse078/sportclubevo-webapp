import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const CANONICAL_LOGO_SRC = "/images/branding/sportclubevo_logo.png";
const LOGO_ASPECT = 1499 / 284;

function ScePlatformWordmark({
  height = 40,
  className,
}: {
  height?: number;
  className?: string;
}) {
  return (
    <Image
      src={CANONICAL_LOGO_SRC}
      alt="SportClubEvo"
      width={Math.round(height * LOGO_ASPECT)}
      height={height}
      priority
      className={cn("h-auto w-auto object-contain", className)}
    />
  );
}

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="sce-login relative flex min-h-screen w-full">
      <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-col lg:min-h-screen lg:flex-row">
        <div
          className={cn(
            "hidden lg:flex lg:w-1/2 flex-col",
            "pl-12 pr-4 py-14 xl:pl-16 xl:py-16",
          )}
        >
          <ScePlatformWordmark height={44} className="max-w-[236px]" />

          <div className="flex flex-1 flex-col justify-center py-8">
            <div className="max-w-[35rem]">
              <p className="sce-login-headline text-[2.125rem] font-bold tracking-[-0.03em] text-[var(--foreground)] xl:text-[2.375rem]">
                Dein Verein.
                <br />
                Gemeinsam organisiert.
              </p>
              <p className="mt-6 max-w-[22rem] text-[0.9375rem] leading-[1.65] text-[var(--text-2)]">
                Plane den Vereinsalltag, koordiniere Aufgaben und behalte die Finanzen im Blick.
              </p>
              <div className="sce-auth-play" aria-hidden="true" />
            </div>
          </div>

          <p className="sce-auth-credit text-[0.6875rem] tracking-wide text-[var(--muted)]">
            © {new Date().getFullYear()} SportClubEvo
          </p>
        </div>

        <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-4 py-8 sm:px-10 lg:py-16">
          <div className="sce-auth-paper w-full max-w-[460px] rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-10 [overflow-wrap:anywhere]">
            <div className="mb-7 lg:hidden">
              <ScePlatformWordmark height={40} className="max-w-[190px]" />
            </div>
            {children}
          </div>
          <div className="mt-6 flex items-center justify-center gap-2.5 text-xs font-medium text-[var(--text-2)]">
            Powered by
            <Image src="/images/branding/tulip-digital-logo-copper-black-tulip.png" alt="Tulip Digital"
              width={128} height={33} className="h-auto w-32" />
          </div>
        </div>
      </div>
    </main>
  );
}

export function AuthTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-[var(--foreground)]">
      {children}
    </h1>
  );
}

export function BackToLogin() {
  return (
    <Link className="sce-link-primary mt-4 flex min-h-11 items-center justify-center text-sm hover:underline" href="/login">
      Zurück zum Login
    </Link>
  );
}

export function PasswordInput({ fieldName, ...props }: ComponentProps<"input"> & { fieldName: string }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const action = fieldName + (visible ? " verbergen" : " anzeigen");

  return (
    <div className="sce-password-field relative">
      <input {...props} className="sce-login-input" type={visible ? "text" : "password"} />
      <button
        type="button"
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-[var(--text-2)] hover:text-[var(--foreground)] focus-visible:outline-2"
        aria-label={action}
        title={action}
        aria-controls={props.id}
        onClick={() => setVisible(!visible)}
      >
        <Icon aria-hidden="true" size={18} />
      </button>
    </div>
  );
}
