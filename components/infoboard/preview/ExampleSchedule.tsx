import { ActivityIcon } from "../screen1/ActivityIcon";
import { TournamentGrid } from "../screen1/TournamentGrid";
import Image from "next/image";
import styles from "./ExampleSchedule.module.css";

// Server-rendered only inside an authenticated, empty editing preview.
// No mock event IDs, assignments or sample data enter the feed or kiosk.
export function ExampleSchedule({ teams = 8 }: { teams?: number } = {}){
  return <section className={styles.example} aria-label="Beispiel für einen Tagesplan">
    <div className={styles.notice}>BEISPIELPLAN · KEINE TERMINE AN DIESEM TAG · NUR IN DER VORSCHAU</div>
    <div className={styles.schedule}>
<div className={styles.block+" "+styles.eight}>
<div className={styles.clock}><b><ActivityIcon kind="TOURNAMENT" />TURNIER</b>12:30<small>bis 15:00</small><i>Brüel Cup</i><small>F-Junioren · {teams} Teams</small></div>
<TournamentGrid example pitch={null} entries={[
  "FC Allschwil", "FC Therwil", "FC Reinach", "FC Aesch",
  "FC Pratteln", "SC Binningen", "FC Arlesheim", "FC Oberwil",
].slice(0, teams).map((name, index) => ({
  id: name, name, room: index < 4 ? "E" + (index + 1) : "0" + (index - 3),
  logo: <Image alt="" width={48} height={48} unoptimized src={`/images/infoboard/studio/club-${index}.png`} />,
}))} /></div>
<div className={styles.grid+" "+styles.labels}>
<div>ZEIT</div>
<div>TEAMS &amp; ANLASS</div>
<div>KABINE</div>
<div>PLATZ</div></div>
<div className={styles.block+" "+styles.grid+" "+styles.match}>
<div className={styles.clock}><b><ActivityIcon kind="MATCH" />TESTSPIEL</b>15:30<small>bis 17:15</small></div>
<div className={styles.team}><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>FC Allschwil II</i></span><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-1.png" /><i>FC Therwil II</i></span></div>
<div className={styles.room}><span>01</span><span>02</span></div>
<div className={styles.pitch}><span>HAUPTPLATZ</span></div></div>
<div className={styles.block+" "+styles.grid+" "+styles.training}>
<div className={styles.clock}><b><ActivityIcon kind="TRAINING" />TRAINING</b>18:45<small>bis 20:15</small></div>
<div className={styles.team}><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>Junioren B1</i></span><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>Junioren C1</i></span></div>
<div className={styles.room}><span>E3</span><span>E2</span></div>
<div className={styles.pitch}><span>KUNSTRASEN 2 B</span><span>KUNSTRASEN 3 A</span></div></div></div>
  </section>;
}
