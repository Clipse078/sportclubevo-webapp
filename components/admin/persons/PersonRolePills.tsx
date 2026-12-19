import { getPersonFunctionLabel } from "@/lib/people/functions";
import styles from "./PersonRolePills.module.css";

const labels = new Map([
  ["CARE", "Betreuung"], ["EQUIPMENT", "Materialwart"],
  ["STAFF", "Staff"], ["MITGLIED", "Mitglied"], ["MINI_SR", "Mini-Schiedsrichter/in"],
]);

function tone(key: string) {
  if (key === "SPIELER") return styles.player;
  if (["TRAINER", "CO_TRAINER", "TORWARTTRAINER"].includes(key)) return styles.coach;
  if (["STAFF", "CARE", "EQUIPMENT", "TEAMMANAGER", "PHYSIO"].includes(key)) return styles.staff;
  if (key === "SCHIEDSRICHTER" || key === "MINI_SR") return styles.referee;
  return styles.club;
}

/** Source flags and actual assignments are deliberately labelled separately. */
export function PersonRolePills({ roles, fromExport = false }: {
  roles: readonly string[];
  fromExport?: boolean;
}) {
  const keys = [...new Set(roles.filter(Boolean))];
  if (!keys.length) return null;
  return (
    <span role="group" aria-label={fromExport ? "Rollen im Export" : "Aktive Rollen"} className={styles.roles}>
      {fromExport && <span className={styles.source}>Im Export</span>}
      {keys.map(key => (
        <span key={key} className={`${styles.pill} ${tone(key)}`}>
          {labels.get(key) ?? getPersonFunctionLabel(key)}
        </span>
      ))}
    </span>
  );
}
