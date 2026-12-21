import { sceStatusTone } from "@/lib/design-system/status-tone";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import type { MeetingLiveData } from "@/lib/meetings/queries";

type ParticipantShape = { imageUrl?: string | null; id: string; name: string; role?: string | null; status: "INVITED" | "PRESENT" | "ABSENT" | "EXCUSED" };

type Props = { dbMeeting?: MeetingLiveData | null; participants?: ParticipantShape[] };

const STATUS_COLOR = { PRESENT: "text-emerald-700", ABSENT: "text-rose-600", EXCUSED: "text-[var(--text-2)]", INVITED: "text-[var(--muted)]" };
const STATUS_LABEL = { PRESENT: "Anwesend", ABSENT: "Abwesend", EXCUSED: "Entschuldigt", INVITED: "Eingeladen" };


export default function VereinsleitungMeetingParticipantsCard({ dbMeeting, participants }: Props) {
  if (dbMeeting) {
    const count = dbMeeting.attendeeCount;
    const present = participants?.filter((p) => p.status === "PRESENT").length ?? 0;
    return (
      <section className="rounded-[30px] border border-slate-200/80 bg-[var(--surface-2)] p-6 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ProductDomainSceIcon name="people" size={16} className="h-4 w-4 text-[var(--sce-primary)]" />
            <h3 className="text-[1.08rem] font-semibold text-[var(--foreground)]">Teilnehmer</h3>
          </div>
          {participants && participants.length > 0 ? (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-2)]">
              {present} / {participants.length}
            </span>
          ) : count ? (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-2)]">{count} Personen</span>
          ) : null}
        </div>

        {participants && participants.length > 0 ? (
          <div className="mt-5 space-y-4">
            {participants.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={36} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--foreground)]">{p.name}</p>
                    {p.role ? <p className="truncate text-xs text-[var(--text-2)]">{p.role}</p> : null}
                  </div>
                </div>
                <span data-sce-status-tone={sceStatusTone(STATUS_LABEL[p.status])} className={`shrink-0 text-xs font-semibold ${STATUS_COLOR[p.status]}`}>{STATUS_LABEL[p.status]}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-[20px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-5 text-center">
            <p className="text-sm text-[var(--text-2)]">Namentliche Teilnehmer noch nicht erfasst.</p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">POST /api/meetings/[id]/participants</p>
          </div>
        )}
      </section>
    );
  }

  return null;
}
