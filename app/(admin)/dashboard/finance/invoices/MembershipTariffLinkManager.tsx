"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import type { readMembershipTariffLinkSettings } from "@/lib/finance/invoicing/membership-tariff-links";
import { closeMembershipTariffLink, loadMembershipTariffLinkSettings, saveMembershipTariffLink } from "./membership-tariff-link-actions";

type Settings = Awaited<ReturnType<typeof readMembershipTariffLinkSettings>>;
type Link = Settings["links"][number];
const field = "min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2";
const formatDay = (day: string) => day.split("-").reverse().join(".");

function status(link: Link, day: string) {
  if (link.categoryArchived || !link.tariffName) return { label: "Nicht verfügbar", tone: "text-[var(--sce-color-status-warning)]" };
  if (link.endsOn && link.endsOn < day) return { label: "Beendet", tone: "text-[var(--muted)]" };
  if (link.startsOn > day) return { label: "Geplant", tone: "text-[var(--sce-color-status-info)]" };
  return { label: "Wirksam", tone: "text-[var(--sce-color-status-success)]" };
}

export function MembershipTariffLinkManager({ tenantId, day, onDenied }: { tenantId: string; day: string; onDenied: () => void }) {
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tariffId, setTariffId] = useState("");
  const [startsOn, setStartsOn] = useState(day);
  const [endsOn, setEndsOn] = useState("");
  const [ending, setEnding] = useState<{ link: Link; day: string }>();

  useEffect(() => {
    let active = true;
    void loadMembershipTariffLinkSettings(tenantId).then(result => {
      if (!active) return;
      if (result.ok) setSettings(result.data);
      else if (result.reason === "denied") onDenied();
      else setError(result.error);
    }).catch(() => { if (active) setError("Zuordnungen derzeit nicht verfügbar."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [tenantId, onDenied]);

  async function refresh(afterId?: string) {
    const result = await loadMembershipTariffLinkSettings(tenantId, afterId);
    if (!result.ok) {
      setSettings(undefined);
      setError(result.error);
      if (result.reason === "denied") onDenied();
      return false;
    }
    setSettings(previous => afterId && previous ? {
      ...result.data, links: [...previous.links, ...result.data.links],
    } : result.data);
    return true;
  }

  async function reload(afterId?: string) {
    setBusy(true); setError(""); setNotice("");
    try { await refresh(afterId); }
    catch { setSettings(undefined); setError("Zuordnungen derzeit nicht verfügbar."); }
    finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || busy) return;
    const category = settings.categories.find(c => c.id === categoryId);
    if (!category || !settings.tariffs.some(t => t.id === tariffId)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await saveMembershipTariffLink(tenantId, {
        categoryId, categoryVersion: category.version, tariffId,
        tariffRevision: settings.tariffRevision, startsOn, endsOn: endsOn || null,
      });
      if (!result.ok) {
        if (result.reason !== "invalid") { setSettings(undefined); setEnding(undefined); }
        setError(result.error);
        if (result.reason === "denied") onDenied();
        return;
      }
      setNotice("Zuordnung gespeichert.");
      setCategoryId(""); setTariffId(""); setEndsOn("");
      await refresh();
    } catch { setSettings(undefined); setError("Speicherstatus unklar. Bitte Zuordnungen neu laden."); }
    finally { setBusy(false); }
  }

  async function end(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ending || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await closeMembershipTariffLink(tenantId, {
        id: ending.link.id, version: ending.link.version, endsOn: ending.day,
      });
      if (!result.ok) {
        if (result.reason !== "invalid") { setSettings(undefined); setEnding(undefined); }
        setError(result.error);
        if (result.reason === "denied") onDenied();
        return;
      }
      setEnding(undefined);
      setNotice("Enddatum gespeichert. Die Historie bleibt erhalten.");
      await refresh();
    } catch { setSettings(undefined); setError("Speicherstatus unklar. Bitte Zuordnungen neu laden."); }
    finally { setBusy(false); }
  }

  return (
    <section className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] p-3" aria-label="Gespeicherte Zuordnungen">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Gespeicherte Zuordnungen</h3>
        <Button type="button" variant="secondary" className="min-h-11" disabled={busy} onClick={() => void reload()}>Aktualisieren</Button>
      </div>
      <p className="text-[var(--muted)]">Stand am {formatDay(day)}. Zuordnungen gelten ab dem gewählten Datum. Es werden keine Rechnungen oder Mitgliedschaften erstellt.</p>
      {busy && <p role="status">Zuordnungen werden verarbeitet …</p>}
      {!!notice && <p role="status" className="text-[var(--sce-color-status-success)]">{notice}</p>}
      {!!error && <p role="alert" className="text-[var(--sce-color-status-error)]">{error}</p>}
      {settings && <>
        {!!settings.unkeyedTariffs && <p className="text-[var(--muted)]">Noch nicht verknüpfbare Tarife: {settings.unkeyedTariffs}. Speichern Sie die Vereinstarife einmal im Beitragseditor.</p>}
        {settings.categories.length > 0 && settings.tariffs.length > 0 ? (
          <form onSubmit={create}>
            <fieldset className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_auto]" disabled={busy}>
              <label className="min-w-0 space-y-1"><span>Mitgliedschaftstyp</span>
                <select className={field} required value={categoryId} onChange={event => setCategoryId(event.target.value)}>
                  <option value="">Typ auswählen</option>
                  {settings.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="min-w-0 space-y-1"><span>Vereinstarif</span>
                <select className={field} required value={tariffId} onChange={event => setTariffId(event.target.value)}>
                  <option value="">Tarif auswählen</option>
                  {settings.tariffs.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <label className="min-w-0 space-y-1"><span>Gültig ab</span><input className={field} type="date" lang="de-CH" value={startsOn} required onChange={event => setStartsOn(event.target.value)} /></label>
              <label className="min-w-0 space-y-1"><span>Gültig bis (optional)</span><input className={field} type="date" lang="de-CH" value={endsOn} min={startsOn} onChange={event => setEndsOn(event.target.value)} /></label>
              <div className="self-end sm:col-span-2 xl:col-span-1">
                <Button type="submit" className="min-h-11" disabled={!categoryId || !tariffId || !startsOn}>Zuordnung speichern</Button>
              </div>
            </fieldset>
          </form>
        ) : <p>Speichern Sie mindestens einen Vereinstarif und einen aktiven Mitgliedschaftstyp.</p>}
        {settings.links.length ? (
          <ul className="divide-y divide-[var(--border)]">
            {settings.links.map(link => {
              const { label, tone } = status(link, day);
              const canEnd = !link.endsOn || link.endsOn > (link.startsOn > day ? link.startsOn : day);
              return (
                <li key={link.id} className="grid min-w-0 items-center gap-2 py-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto_auto]">
                  <span className="min-w-0 break-words"><strong>{link.categoryName}</strong> → {link.tariffName ?? "Tarif nicht verfügbar"}</span>
                  <span className="text-[var(--muted)]">{formatDay(link.startsOn)} – {link.endsOn ? formatDay(link.endsOn) : "offen"}</span>
                  <span className={tone}>{label}</span>
                  {canEnd && <Button type="button" variant="secondary" className="min-h-11 justify-self-start" disabled={busy}
                    aria-label={`Enddatum für ${link.categoryName} – ${link.tariffName ?? "Tarif"} setzen`}
                    onClick={() => { setEnding({ link, day: link.startsOn > day ? link.startsOn : day }); setError(""); setNotice(""); }}>Enddatum setzen</Button>}
                  {ending?.link.id === link.id && (
                    <form className="flex flex-wrap items-end gap-2 md:col-span-4" onSubmit={end}>
                      <label className="min-w-0 space-y-1"><span>Letzter gültiger Tag</span>
                        <input className={field} type="date" lang="de-CH" required value={ending.day} min={link.startsOn} max={link.endsOn ?? undefined}
                          onChange={event => setEnding({ link, day: event.target.value })} />
                      </label>
                      <Button type="submit" className="min-h-11" disabled={busy}>Enddatum speichern</Button>
                      <Button type="button" variant="secondary" className="min-h-11" disabled={busy} onClick={() => setEnding(undefined)}>Abbrechen</Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        ) : <p>Noch keine gespeicherten Zuordnungen.</p>}
        {settings.nextId && <Button type="button" variant="secondary" className="min-h-11" disabled={busy} onClick={() => void reload(settings.nextId!)}>Weitere Zuordnungen</Button>}
      </>}
    </section>
  );
}
