import { CommunicationSceIcon } from "@/components/icons/domain-sce-icon-components";
import { trialRemarks } from "@/lib/registrations/detail-view";

export function TrialRemarks({ registration, inset = false }: {
  inset?: boolean;
  registration: { type: string; message?: string | null; payloadJson?: unknown };
}) {
  if (registration.type !== "PROBETRAINING") return null;
  const notes = trialRemarks(registration);
  if (!notes.length) return null;

  return (
    <section aria-label="Bemerkungen zur Anmeldung"
      className={`min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4${inset ? " mx-6 my-4" : ""}`}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <CommunicationSceIcon className="h-4 w-4 shrink-0" />
        Bemerkungen zur Anmeldung
      </h3>
      {notes.map((note, index) => (
        <p key={index} className="mt-2 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
          {note}
        </p>
      ))}
    </section>
  );
}
