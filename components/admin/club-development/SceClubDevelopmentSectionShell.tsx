import type { ReactNode } from "react";
import Link from "@/components/sce/navigation/IntentLink";
import { ArrowRight } from "lucide-react";
import {
  SCE_CD_SECTION_BODY_CLASS,
  SCE_CD_SECTION_HEADER_CLASS,
  SCE_CD_SECTION_SHELL_CLASS,
} from "./sce-club-development-surface-styles";

type Props = {
  title: string;
  titleDetail?: string;
  visuallyHideTitle?: boolean;
  children: ReactNode;
  href?: string;
  linkLabel?: string;
  headerAside?: ReactNode;
  bodyClassName?: string;
  testId?: string;
  linkTestId?: string;
};

export default function SceClubDevelopmentSectionShell({
  title,
  titleDetail,
  visuallyHideTitle = false,
  children,
  href,
  linkLabel,
  headerAside,
  bodyClassName,
  testId,
  linkTestId,
}: Props) {
  return (
    <section className={SCE_CD_SECTION_SHELL_CLASS} data-testid={testId}>
      <div className={visuallyHideTitle && !href && !headerAside ? "sr-only" : SCE_CD_SECTION_HEADER_CLASS}>
        <h2 className={"min-w-0 text-base font-semibold leading-snug tracking-tight [overflow-wrap:anywhere] text-[var(--foreground)]" + (titleDetail ? " flex-1" : "")}>{title}{titleDetail && <span className="block text-xs font-medium text-[var(--text-2)] sm:inline sm:text-sm"><span className="hidden sm:inline"> · </span>{titleDetail}</span>}</h2>
        {headerAside ??
          (href && linkLabel ? (
            <Link
              href={href}
              data-testid={linkTestId}
              className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-1 rounded-xl px-2 text-sm font-semibold [overflow-wrap:anywhere] focus-visible:outline-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 text-[var(--sce-primary)] hover:underline"
            >
              {linkLabel}
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
            </Link>
          ) : null)}
      </div>
      <div className={bodyClassName ?? SCE_CD_SECTION_BODY_CLASS}>{children}</div>
    </section>
  );
}