import s from "./DevelopmentTree.module.css";

export default function CompletionCount({
  count,
  unit = "Aufgaben",
}: {
  count?: { completed: number; total: number };
  unit?: string;
}) {
  if (!count) return null;
  const label = `${count.completed} von ${count.total} ${unit} abgeschlossen`;
  const percent = count.total ? Math.round(100 * count.completed / count.total) : 0;
  return (
    <span className={s.count} title={label}>
      <span className={s.countTrack} aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
      <span aria-hidden="true">{count.completed}/{count.total} {unit}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
