import type { ReactNode } from "react";
import styles from "../preview/ExampleSchedule.module.css";

export const TEAMS_PER_PAGE = 8;

type Entry = {
  id: string;
  logo: ReactNode;
  name: string;
  room: string | null;
};

export function TournamentGrid({ entries, pitch, offset = 0, example = false }: {
  entries: Entry[];
  pitch: string | null;
  offset?: number;
  example?: boolean;
}) {
  const grouped = example && entries.length > 4;
  return (
    <div className={styles.singleCup} data-rows={entries.length}
      aria-label={offset ? `Teams ${offset + 1}–${offset + entries.length}` : undefined}>
      <div className={styles.team}>
        {entries.map(entry => (
          <span key={entry.id}>{entry.logo}<i>{entry.name}</i></span>
        ))}
      </div>
      <div className={styles.room}>
        {entries.map(entry => <span key={entry.id}>{entry.room || "—"}</span>)}
      </div>
      <div className={styles.pitch}
        style={grouped ? { gridTemplateRows: `4fr ${entries.length - 4}fr` } : undefined}>
        {grouped ? ["A", "B"].map(letter => (
          <span key={letter}><small>Gruppe {letter}</small>KUNSTRASEN 2 {letter}</span>
        )) : <span>{example ? "KUNSTRASEN 2 A" : pitch || "—"}</span>}
      </div>
    </div>
  );
}
