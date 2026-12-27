"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { SportMeetingRoomGlyph, SportVenueGlyph } from "@/components/design-system/icons/SportProfileGlyph";
import { knownTenantSport } from "@/lib/tenant-runtime/sport-profile";
import styles from "./FirstBoard.module.css";

type ExampleRow = [time: string, title: string, location: string, icon?: "meeting-room"];

export function FirstBoard({ club, sport, light, logo, color }: {
  logo?: string | null;
  color?: string | null;
  club: string;
  sport: string | null;
  light: boolean;
}) {
  const router = useRouter();
  const profile = knownTenantSport(sport);
  const basketball = profile === "BASKETBALL";
  const [preset, setPreset] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);
  const accent = color && /^#[a-f0-9]{6}$/i.test(color) ? color : undefined;
  const presets = [
    ["Eingang", basketball ? "Halleneingang" : "Eingang", basketball ? "Heute in der Halle" : "Heute im Verein"],
    ["Garderoben", "Garderoben", "Dein Training und Spiel"],
    ["Treffpunkt", profile === "FOOTBALL" ? "Clubhaus" : "Foyer", "Willkommen bei uns"],
  ];
  const [name, setName] = useState(basketball ? "Halleneingang" : "Eingang");
  const [subtitle, setSubtitle] = useState(basketball ? "Heute in der Halle" : "Heute im Verein");
  const [bright, setBright] = useState(light);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  const rows: ExampleRow[] = basketball
    ? [["17:00", "U14 Training", "Court 1"], ["18:30", "U18 Training", "Court 2"], ["20:00", "Heimspiel", "Court 1"]]
    : profile === "FOOTBALL"
      ? [["17:00", "Nachwuchs-Training", "Fussballplatz 1"], ["18:30", "Junioren-Training", "Fussballplatz 2"], ["20:00", "Heimspiel", "Fussballplatz 1"]]
      : [["17:00", "Training", "Spielstätte"], ["18:30", "Sitzung", "Sitzungszimmer", "meeting-room"], ["20:00", "Vereinsanlass", "Foyer"]];

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || created || !name.trim() || !subtitle.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/infoboards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), subtitle: subtitle.trim(),
          showDate: preset !== 1, showTime: preset !== 2,
          theme: bright ? "LIGHT" : "DARK", templateType: "TAGESUEBERSICHT", draft: true }),
      });
      const result = await response.json();
      if (!response.ok || !result.board?.id || result.board.status !== "DRAFT") {
        setError(result.error || "Entwurf nicht bestätigt. Bitte prüfe die Übersicht.");
        return;
      }
      setCreated(result.board.id);
    } catch {
      setError("Verbindung unterbrochen. Prüfe die Übersicht, bevor du es erneut versuchst.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.shell} aria-label="Erstes Infoboard">
      <figure>
        <div className={styles.screen} data-light={bright}>
          <header>
            {logo && !logoFailed && /^(https:\/\/|\/(?!\/))/i.test(logo) ?
              <Image unoptimized src={logo} width={80} height={80} alt="" onError={() => setLogoFailed(true)} /> :
              <b aria-hidden="true">{club.trim().slice(0, 2).toUpperCase()}</b>}
            <strong>{club}</strong>
            {preset !== 1 && <span>Mo, 21.12.</span>}
            {preset !== 2 && <span>16:45</span>}
          </header>
          <div className={styles.line} style={{ backgroundColor: accent }} />
          <h2>{subtitle.trim() || "Tagesplan"}</h2>
          {rows.map(([time, team, place, icon]) => (
            <div className={styles.row} key={time}>
              <span>{time}</span><strong>{team}</strong>
              <span className={styles.location}>
                {icon === "meeting-room" ? <SportMeetingRoomGlyph size={14} /> : <SportVenueGlyph sport={sport} size={14} />}
                <span>{place}</span>
              </span>
            </div>
          ))}
        </div>
        <figcaption>Beispiel · Diese Termine werden nicht übernommen. Dein Tagesplan nutzt später die freigegebenen Termine aus der Vereinsplanung.</figcaption>
      </figure>
      {created ? (
        <div className={styles.panel} role="status">
          <small>Entwurf gespeichert</small>
          <h2>{name} ist bereit</h2>
          <p>Deine Anzeige ist noch privat. Prüfe das Layout und die freigegebenen Termine. Unter «Gerät» kannst du die Anzeige aktivieren und am Bildschirm öffnen.</p>
          <button className={styles.primary} onClick={() => router.push("/dashboard/infoboard/" + created)}>Layout prüfen →</button>
          <button onClick={() => router.refresh()}>Zur Übersicht</button>
        </div>
      ) : (
        <form className={styles.panel} onSubmit={create}>
          <small>{basketball ? "Basketball · " : ""}Tagesplan</small>
          <h2>Dein erstes Infoboard</h2>
          <div role="group" aria-label="Standortvorlagen" className={styles.presets}>
            {presets.map(([label, location, title], index) => (
              <button key={label} type="button" disabled={busy} aria-pressed={preset === index}
                onClick={() => {
                  if (name === presets[preset][1]) setName(location);
                  if (subtitle === presets[preset][2]) setSubtitle(title);
                  setPreset(index);
                }}>
                <span className={styles.mini} aria-hidden="true">
                  <span>{index !== 1 && "Mo"} {index !== 2 && "16:45"}</span>
                </span>
                {label}
              </button>
            ))}
          </div>
          <label>Wo steht der Bildschirm?
            <input required maxLength={120} value={name} disabled={busy} onChange={e => setName(e.target.value)} />
          </label>
          <label>Titel auf dem Bildschirm
            <input required maxLength={80} value={subtitle} disabled={busy} onChange={e => setSubtitle(e.target.value)} />
          </label>
          <div role="group" aria-label="Darstellung">
            {["Dunkel", "Hell"].map((title, i) => (
              <button key={title} type="button" disabled={busy} aria-pressed={bright === Boolean(i)} onClick={() => setBright(Boolean(i))}>{title}</button>
            ))}
          </div>
          <p>{preset === 0 ? "Datum und Uhrzeit im Blick." : preset === 1 ? "Nur die Uhrzeit im Kopfbereich." : "Datum ohne Uhrzeit im Kopfbereich."} Alle Vorlagen zeigen den Tagesplan.</p>
          <button className={styles.primary} disabled={busy || !name.trim() || !subtitle.trim()}>{busy ? "Wird erstellt …" : "Entwurf erstellen →"}</button>
          <p>Nur für deinen Verein sichtbar, bis du die Anzeige aktivierst.</p>
          {error && <div role="alert">{error} <button type="button" onClick={() => router.refresh()}>Übersicht prüfen</button></div>}
        </form>
      )}
    </section>
  );
}
