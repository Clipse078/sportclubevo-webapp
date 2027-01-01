import type { ReactNode } from "react";
import styles from "../preview/ExampleSchedule.module.css";

export const TEAMS_PER_PAGE = 12;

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
  const count = Math.ceil(entries.length / 4);
  return (
    <div className={styles.groups} data-columns={count}
      style={{ gridTemplateColumns: `repeat(${count},minmax(0,1fr))` }}>
      {Array.from({ length: count }, (_, index) => {
        const start = Math.ceil(index * entries.length / count);
        const end = Math.ceil((index + 1) * entries.length / count);
        const letter = String.fromCharCode(65 + index);
        return (
          <div key={index} className={styles.pool}>
            <div className={styles.meta}>
              <b>{count === 1 ? "TEAMS" : example ? "GRUPPE " + letter : "TEAMS " + (offset + start + 1) + "–" + (offset + end)}</b>
              <strong>{example ? "KUNSTRASEN 2 " + letter : pitch}</strong>
              <em>KABINE</em>
            </div>
            {entries.slice(start, end).map(entry => (
              <div key={entry.id} className={styles.club}>
                <div className={styles.crest}>{entry.logo}</div>
                <i>{entry.name}</i>
                <b>{entry.room || "—"}</b>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
