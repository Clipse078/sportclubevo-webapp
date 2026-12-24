"use client";

import { SCE_SURFACE_STANDARD_PANEL } from "@/lib/shell/sce-surface-system";
import { cn } from "@/lib/cn";
import { inboxMailboxStatusLabel } from "@/lib/communication/inbox/inbox-display";

type PublicMailbox = {
  id: string;
  displayName: string;
  emailAddress: string;
  status: string;
  hasCredential: boolean;
  lastSyncSuccessAt: string | null;
  lastSyncErrorMessage: string | null;
};

export default function CommunicationMailboxSettingsForm({ initialMailboxes }: { initialMailboxes: PublicMailbox[] }) {
  return (
    <div className="space-y-4">
      <section className={cn(SCE_SURFACE_STANDARD_PANEL, "p-4")}>
        <h2 className="text-base font-semibold tracking-tight">Kommunikation in SCE</h2>
        <p className="mt-2 text-sm text-[var(--text-2)]">
          Persönliche E-Mail-Postfächer werden nicht mehr mit SCE verbunden.
          Bestehende Nachrichten und Verbindungen bleiben unverändert.
        </p>
      </section>
      <section className={cn(SCE_SURFACE_STANDARD_PANEL, "p-4")}>
        <h2 className="text-base font-semibold tracking-tight">Bestehende Verbindungen</h2>
        <ul className="mt-3 divide-y divide-[var(--border)] [overflow-wrap:anywhere]">
          {initialMailboxes.map((mailbox) => (
            <li key={mailbox.id} className="py-3">
              <p className="text-sm font-medium">{mailbox.displayName} · {mailbox.emailAddress}</p>
              <p className="text-xs text-[var(--text-2)]">
                {inboxMailboxStatusLabel(mailbox.status)}
                {mailbox.hasCredential ? " · Zugangsdaten hinterlegt" : " · Keine Zugangsdaten"}
              </p>
              {mailbox.lastSyncSuccessAt && <p className="text-xs text-[var(--text-2)]">
                Letzter erfolgreicher Abruf: {new Date(mailbox.lastSyncSuccessAt).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })}
              </p>}
              {mailbox.lastSyncErrorMessage && <p className="text-xs text-[var(--sce-danger)]">{mailbox.lastSyncErrorMessage}</p>}
            </li>
          ))}
          {initialMailboxes.length === 0 && <li className="py-4 text-sm text-[var(--text-2)]">Keine bestehenden Postfachverbindungen.</li>}
        </ul>
      </section>
    </div>
  );
}
