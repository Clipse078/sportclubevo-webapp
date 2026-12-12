"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SceIcon } from "@/components/design-system/icons/SceIcon";
import { ChevronRight, X } from "lucide-react";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import type { SceActivityPresentationModel } from "@/lib/sporting-activity-presentation/canonical/types";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { cn } from "@/lib/cn";

const providers = ["outlook", "google", "apple", "other"] as const;
type Provider = typeof providers[number];

type Props = {
  resourceKey: string;
  title: string;
  scheduleLabel: string;
  status?: string;
  model?: SceActivityPresentationModel;
  club?: ClubIdentity;
  compact?: boolean;
  destination?: string;
};

export function AddToCalendar(props: Props) {
  const { status, resourceKey } = props;
  if (status !== "scheduled" || !/^(event|meeting|training-session):/.test(resourceKey)) return null;
  return <CalendarChoice key={resourceKey} {...props} />;
}

function CalendarChoice({ resourceKey, title, model, club, compact, scheduleLabel, destination }: Props) {
  const t = useTranslations("PersonalDashboard.calendar.add");
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [active, setActive] = useState(!!destination);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [message, setMessage] = useState("");
  const fixture = model?.kind === "MATCH" ? model.fixture : null;
  const identity = model?.kind === "TOURNAMENT" ? model.organiser
    : model && "tenantClub" in model ? model.tenantClub ?? club : club;
  const label = fixture ? fixture.home.displayName + " – " + fixture.away.displayName : title;

  useLayoutEffect(() => {
    if (active && !dialog.current?.open) dialog.current?.showModal();
  }, [active]);

  async function choose(provider: Provider) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(provider);
    setMessage("");
    try {
      const response = await fetch("/api/dashboard/calendar-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourceKey, provider }),
        signal: controller.signal,
        redirect: "error",
      });
      if (!response.ok) throw new Error();
      if (provider === "google") {
        const { url } = await response.json();
        if (new URL(url).origin !== "https://calendar.google.com") throw new Error();
        if (dialog.current?.open) window.location.assign(url);
        return;
      }
      if (!response.headers.get("content-type")?.startsWith("text/calendar")) throw new Error();
      const file = await response.blob();
      if (!dialog.current?.open) return;
      const anchor = document.createElement("a");
      anchor.href = URL.createObjectURL(file);
      anchor.download = "SportClubEvo.ics";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
      setMessage(t("download", { provider: t(provider) }));
    } catch {
      if (!controller.signal.aborted) setMessage(t("error"));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  return (
    <>
      <button type="button" title={t("action")} aria-haspopup="dialog"
        aria-label={compact ? t("action") + " · " + label : t("action")}
        className={cn("inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[var(--sce-ink-on-sand)] hover:bg-[var(--sce-sand)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
          compact ? "w-10" : "border border-[var(--border)] bg-[var(--surface)] px-3")}
        onClick={() => { setActive(true); setMessage(""); }}>
        <SceIcon artwork="tulip" name="planning" size={20} />
        {!compact && t("action")}
      </button>
      <dialog ref={dialog} aria-label={t("action")}
        onKeyDown={(event) => event.stopPropagation()}
        onClose={() => { setActive(false); request.current?.abort(); request.current = null; setBusy(null); }}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[25rem] max-w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-left text-[var(--foreground)] shadow-xl backdrop:bg-black/30">
        {active && <>
        <div className="flex items-center justify-between gap-2 px-5 pt-3">
          <h3 className="text-base font-semibold">{t("action")}</h3>
          <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}
            className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-[var(--sce-sand)]"><X size={18} aria-hidden /></button>
        </div>
        <div className="mx-4 mb-2 mt-3 flex items-center justify-center gap-2 rounded-xl bg-[var(--sce-sand)] p-4 text-center text-sm font-semibold [overflow-wrap:anywhere]">
          {fixture ? [fixture.home, fixture.away].map((side, index) => (
            <div key={index} className="flex min-w-0 flex-1 flex-col items-center gap-2">
              <ClubCrest identity={side} density="management" decorative />
              <span>{side.displayName}</span>
              <span className="text-xs font-normal text-[var(--text-2)]">{index === 0 ? t("home") : t("away")}</span>
            </div>
          )) : (
            <>{identity && <ClubCrest identity={identity} density="compact" />}<span>{title}</span></>
          )}
        </div>
        <p className="mb-2 px-4 text-center text-sm font-medium tabular-nums text-[var(--text-2)]">{scheduleLabel}</p>
        <div className="mx-4 divide-y divide-[var(--border)]" aria-busy={!!busy}>
          {providers.filter(p => !destination || p === destination).map((provider) => (
            <button key={provider} type="button" disabled={!!busy} onClick={() => choose(provider)}
              className="flex min-h-12 w-full items-center justify-between rounded-lg px-3 text-sm font-medium hover:bg-[var(--sce-sand)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] disabled:opacity-60">
              {t(provider)}{busy === provider ? "…" : <ChevronRight size={16} aria-hidden />}
            </button>
          ))}
        </div>
        <p role="status" className="px-6 pb-5 pt-3 text-sm leading-5 text-[var(--text-2)]">{message || t("notice")}</p>
        </>}
      </dialog>
    </>
  );
}
