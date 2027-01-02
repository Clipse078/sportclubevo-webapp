import styles from "../preview/ExampleSchedule.module.css";

export function ScheduleHeadings() {
  return (
    <div className={styles.labels}>
      <div>ZEIT</div>
      <div>TEAMS</div>
      <div>KABINE</div>
      <div>PLATZ</div>
    </div>
  );
}
