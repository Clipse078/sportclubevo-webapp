import { PersonAvatar } from "@/components/shared/PersonAvatar";
import type { CommunicationRecipient } from "@/lib/communication/recipient-resolver";

export function EmailRecipientIdentity({ recipient }: { recipient: CommunicationRecipient }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-[var(--text-2)]">An</p>
      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--border)] px-3 py-2">
        <PersonAvatar name={recipient.displayName} size={36} />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold text-[var(--foreground)]">{recipient.displayName}</p>
          <p className="text-xs text-[var(--text-2)]">
            {recipient.available ? recipient.email : "Keine E-Mail-Adresse verfügbar"}
          </p>
        </div>
      </div>
    </div>
  );
}
