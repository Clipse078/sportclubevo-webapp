import { assignmentReview } from "@/lib/matchday/attention-plan";
import { prisma } from "@/lib/db/prisma";
import { readHomeMatchReadiness } from "@/lib/matchday/home-readiness";

const pitchText = {
  MISSING: "Zuteilung fehlt", REVIEW: "Zuteilung prüfen", ALLOCATED: "Zugeteilt", UNKNOWN: "Keine Angabe",
};
const staffText = {
  MISSING: "Zuteilung fehlt", ASSIGNED_UNCONFIRMED: "Zugewiesen · Zusage offen", UNKNOWN: "Keine Angabe",
};

type Board = Awaited<ReturnType<typeof readHomeMatchReadiness>>;

/** Server component. The host supplies its selected team only. Never
 * hydrate a session, source link or participation record into the client. */
export async function HomeMatchReadiness({ teamId, teamSeasonId }: { teamId: string; teamSeasonId: string }) {
  const now = new Date();
  const board = await readHomeMatchReadiness(prisma, { teamId, teamSeasonId, weekendAt: now });
  return <HomeMatchSummary board={board} now={now} />;
}

export function HomeMatchSummary({ board, now }: { board: Board; now: Date }) {
  const { matches, timeZone, truncated } = board;
  const day = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "short", timeZone });
  const clock = new Intl.DateTimeFormat("de-CH", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  const due = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  function suggestion(match: Board["matches"][number], issue: "pitch-allocation" | "trainer-assignment") {
    if (match.kickoff && Date.parse(match.kickoff) <= +now) return null;
    const review = assignmentReview(match, issue);
    if (!review) return null;
    const role = review.proposedOwnerRole === "MATCH_OPERATIONS" ? "Spielbetrieb" : "Teamkoordination";
    const date = review.proposedDueAt;
    return <p className="mt-1 text-sm [overflow-wrap:anywhere]">
      Vorschlag: {role} · {date ? <>
        {Date.parse(date) < +now ? "Überfällig seit " : "Prüfen bis "}
        <time dateTime={date}>{due.format(new Date(date))}</time>
      </> : "Frist offen"}
    </p>;
  }
  return (
    <section aria-label="Heimspiele am Wochenende" className="min-w-0 space-y-3">
      <h2 className="text-lg font-semibold">Heimspiele am Wochenende</h2>
      {!matches.length ? <p>Für dieses Wochenende sind keine Heimspiele freigegeben.</p> : <>
        {truncated && <p role="status">Nur die ersten {matches.length} Heimspiele werden angezeigt.</p>}
        <ol className="divide-y divide-[var(--border)]">
          {matches.map(match => {
            const { kickoff, scheduledDate, pitch, coaching, regularSquad } = match;
            const when = new Date(scheduledDate);
            const remaining = +when - +now;
            const missing = pitch === "MISSING" || coaching === "MISSING" || pitch === "REVIEW";
            const urgent = missing && kickoff && remaining > 0 && remaining <= 86_400_000;
            return (
              <li key={match.eventId} className="space-y-2 py-3 text-sm">
                <h3 className="font-semibold">
                  {day.format(when)} · {kickoff ? clock.format(when) : "Anspielzeit offen"}
                </h3>
                {urgent && <p className="font-semibold text-[var(--sce-primary)]">Anpfiff in höchstens 24 Stunden · Zuteilung prüfen</p>}
                <dl className="grid gap-2 sm:grid-cols-3">
                  <div><dt className="text-[var(--muted)]">Platz</dt><dd>{pitchText[pitch]}{suggestion(match, "pitch-allocation")}</dd></div>
                  <div><dt className="text-[var(--muted)]">Trainerteam</dt><dd>{staffText[coaching]}{suggestion(match, "trainer-assignment")}</dd></div>
                  <div><dt className="text-[var(--muted)]">Stammkader</dt><dd>
                    {regularSquad ? `${regularSquad.confirmed} von ${regularSquad.selected} zugesagt` : "Keine Angabe"}
                  </dd></div>
                </dl>
              </li>
            );
          })}
        </ol>
        <p className="text-sm text-[var(--muted)]">
          Noch separat prüfen: Mindestkader, Schiedsrichter, Material und Anreise.
        </p>
      </>}
    </section>
  );
}
