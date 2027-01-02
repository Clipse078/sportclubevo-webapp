import { prisma } from "@/lib/db/prisma";
import { previewTrainingContent } from "@/lib/training/content/session-preview";

type Preview = Parameters<typeof previewTrainingContent>;
type Props = { target: Preview[1]; library: Preview[2]; sequence: Preview[3] };

const minutes = new Intl.NumberFormat("de-CH", { maximumFractionDigits: 1 });

/** Server only. The host resolves trusted club content, never a request
 * catalogue. Recheck the session and trainer before rendering any drill. */
export async function TrainingPitchPlan({ target, library, sequence }: Props) {
  const { blocks, remainingMinutes } = await previewTrainingContent(prisma, target, library, sequence);
  const planned = blocks.reduce((sum, block) => sum + block.minutes, 0);
  const start = Date.parse(blocks[0].from);
  const spare = remainingMinutes < 1 ? "Weniger als 1 Min." : minutes.format(remainingMinutes) + " Min.";

  return (
    <section aria-label="Trainingsablauf" className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <header>
        <h2 className="text-lg font-semibold">Trainingsablauf</h2>
        <p className="text-sm">
          {blocks.length === 1 ? "1 Übung" : blocks.length + " Übungen"} · {planned} Min.
          {remainingMinutes > 0 && <> · {spare} noch frei</>}
        </p>
      </header>
      <ol className="divide-y divide-[var(--border)]">
        {blocks.map(block => {
          const offset = (Date.parse(block.from) - start) / 60_000;
          const age = block.minAge === block.maxAge ? String(block.minAge) : block.minAge + "–" + block.maxAge;
          return (
            <li key={block.from} className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
              <p className="font-semibold tabular-nums text-[var(--sce-primary)]">
                {offset}–{offset + block.minutes} Min.
              </p>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold">{block.title}</h3>
                <p className="text-sm text-[var(--muted)]">{block.minutes} Min. · {age} Jahre</p>
                {block.equipment.length > 0 && <p><strong>Material</strong> {block.equipment.join(", ")}</p>}
                {block.points.length > 0 && <p><strong>Coachingpunkte</strong> {block.points.join(" · ")}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
