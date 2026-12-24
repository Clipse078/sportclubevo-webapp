"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { tenantDocumentationPagePath } from "@/lib/tenant-documentation/sce-tenant-documentation-handoff";
import { TENANT_DOCUMENTATION_SECONDARY_BUTTON_CLASS } from "@/lib/tenant-documentation/tenant-documentation-visual-styles";

type RestoreSource = "archive" | "trash";

export function TenantDocumentationArchivRestoreButton({
  pageId,
  pageTitle,
  source = "archive",
}: {
  pageId: string;
  pageTitle?: string;
  source?: RestoreSource;
}) {
  const router = useRouter();
  const locked = useRef(false);
  const [state, setState] = useState<"idle" | "busy" | "restored">("idle");
  const [error, setError] = useState<string | null>(null);

  async function restore() {
    if (locked.current) return;
    locked.current = true;
    setState("busy");
    setError(null);
    try {
      const response = await fetch(`/api/tenant-documentation/pages/${encodeURIComponent(pageId)}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source }),
      });
      const payload = await response.json() as { href?: string; error?: string } | null;
      if (!response.ok) {
        setError(typeof payload?.error === "string" ? payload.error : "Wiederherstellen fehlgeschlagen.");
        locked.current = false;
        setState("idle");
        return;
      }

      setState("restored");
      if (payload?.href === tenantDocumentationPagePath(pageId)) router.push(payload.href);
      else router.refresh();
    } catch {
      setError("Wiederherstellen fehlgeschlagen. Bitte aktualisiere die Liste und versuche es erneut.");
      locked.current = false;
      setState("idle");
    }
  }

  const label = state === "restored"
    ? "Wiederhergestellt"
    : state === "busy"
      ? "Wird wiederhergestellt…"
      : "Wiederherstellen";

  return (
    <div className="flex min-w-0 flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        aria-label={pageTitle ? `${label} · ${pageTitle}` : label}
        aria-busy={state === "busy"}
        disabled={state !== "idle"}
        onClick={() => void restore()}
        className={TENANT_DOCUMENTATION_SECONDARY_BUTTON_CLASS}
      >
        {label}
      </button>
      {error ? <p role="alert" className="max-w-xs text-xs text-red-700">{error}</p> : null}
    </div>
  );
}
