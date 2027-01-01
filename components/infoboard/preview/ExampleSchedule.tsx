import Image from "next/image";
import styles from "./ExampleSchedule.module.css";

// Server-rendered only inside an authenticated, empty editing preview.
// No mock event IDs, assignments or sample data enter the feed or kiosk.
export function ExampleSchedule(){
  return <section className={styles.example} aria-label="Beispiel für einen Tagesplan">
    <div className={styles.notice}>BEISPIELPLAN · KEINE TERMINE AN DIESEM TAG · NUR IN DER VORSCHAU</div>
    <div className={styles.schedule}>
<div className={styles.block+" "+styles.eight}>
<div className={styles.clock}><b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7M18 5h4q0 7-5 7M12 15v5M7 21h10"/></svg>TURNIER</b>12:30<small>bis 15:00</small><i>Brüel Cup</i><small>F-Junioren · 8 Teams</small></div>
<div className={styles.pool}>
<div className={styles.meta}><b>GRUPPE A</b> KUNSTRASEN 2 A<em>KABINE</em></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>FC Allschwil</i><b>E1</b></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-1.png" /><i>FC Therwil</i><b>E2</b></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-2.png" /><i>FC Reinach</i><b>E3</b></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-3.png" /><i>FC Aesch</i><b>E4</b></div></div>
<div className={styles.pool}>
<div className={styles.meta}><b>GRUPPE B</b> KUNSTRASEN 2 B<em>KABINE</em></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-4.png" /><i>FC Pratteln</i><b>01</b></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-5.png" /><i>SC Binningen</i><b>02</b></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-6.png" /><i>FC Arlesheim</i><b>03</b></div>
<div className={styles.club}><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-7.png" /><i>FC Oberwil</i><b>04</b></div></div></div>
<div className={styles.grid+" "+styles.labels}>
<div>ZEIT</div>
<div>TEAMS &amp; ANLASS</div>
<div>KABINE</div>
<div>PLATZ</div></div>
<div className={styles.block+" "+styles.grid+" "+styles.match}>
<div className={styles.clock}><b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d="M2 5h20v14H2ZM12 5v14M2 9h3v6H2M22 9h-3v6h3M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"/></svg>TESTSPIEL</b>15:30<small>bis 17:15</small></div>
<div className={styles.team}><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>FC Allschwil II</i></span><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-1.png" /><i>FC Therwil II</i></span></div>
<div className={styles.room}><span>01</span><span>02</span></div>
<div className={styles.pitch}><span>HAUPTPLATZ</span></div></div>
<div className={styles.block+" "+styles.grid+" "+styles.training}>
<div className={styles.clock}><b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d="M10 4h4l5 15H5ZM3 21h18M8 12h8"/></svg>TRAINING</b>18:45<small>bis 20:15</small></div>
<div className={styles.team}><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>Junioren B1</i></span><span><Image alt="" width={48} height={48} unoptimized src="/images/infoboard/studio/club-0.png" /><i>Junioren C1</i></span></div>
<div className={styles.room}><span>E3</span><span>E2</span></div>
<div className={styles.pitch}><span>KUNSTRASEN 2 B</span><span>KUNSTRASEN 3 A</span></div></div></div>
  </section>;
}
