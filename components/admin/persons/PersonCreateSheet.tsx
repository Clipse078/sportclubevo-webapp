"use client";

import { NativeSwitch } from "@/components/ui/SwitchToggle";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, UserPlus } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { PERSON_FUNCTION_OPTIONS, PERSON_FUNCTIONS } from "@/lib/people/functions";

type OrgUnitOption = { id: string; name: string };
type TeamOption = {
  id: string;
  name: string;
  shortName?: string | null;
  orgUnitIds?: string[];
};
type SeasonOption = { id: string; name: string };

type DuplicateCandidate = { id: string; name: string; email: string | null };

type PersonCreateSheetProps = {
  open: boolean;
  onClose: () => void;
  orgUnits: OrgUnitOption[];
  teams: TeamOption[];
  activeSeason: SeasonOption | null;
  canAssign?: boolean;
};

type Recovery = { kind: "assignment"; personId: string } | { kind: "create" };

export default function PersonCreateSheet({
  open,
  onClose,
  orgUnits,
  teams,
  activeSeason,
  canAssign = false,
}: PersonCreateSheetProps) {
  const router = useRouter();

  // Person identity
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [notes, setNotes] = useState("");

  // Assignment
  const [addAssignment, setAddAssignment] = useState(false);
  const [orgUnitId, setOrgUnitId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [functionKey, setFunctionKey] = useState("");
  const [customFunction, setCustomFunction] = useState("");
  const [seasonId, setSeasonId] = useState(activeSeason?.id ?? "");

  // Duplicate awareness
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [duplicateCheckDone, setDuplicateCheckDone] = useState(false);
  const duplicateRequest = useRef<AbortController | null>(null);
  const invalidateDuplicateCheck = useCallback(() => {
    duplicateRequest.current?.abort();
    duplicateRequest.current = null;
    setCheckingDuplicates(false);
    setDuplicates([]);
    setDuplicateCheckDone(false);
  }, []);

  // Form state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const submitting = useRef(false);
  const wasOpen = useRef(false);
  const submitHasAssignment = canAssign && addAssignment;

  // Reset on open
  useEffect(() => {
    invalidateDuplicateCheck();
    if (open && !wasOpen.current) {
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setDateOfBirth("");
      setNotes("");
      setAddAssignment(false);
      setOrgUnitId("");
      setTeamId("");
      setFunctionKey("");
      setCustomFunction("");
      setSeasonId(activeSeason?.id ?? "");
      setError(null);
      setRecovery(null);
    }
    wasOpen.current = open;
    return () => {
      duplicateRequest.current?.abort();
      duplicateRequest.current = null;
    };
  }, [open, activeSeason?.id, invalidateDuplicateCheck]);

  // Filter teams by selected orgUnit
  const filteredTeams = orgUnitId
    ? teams.filter(
        (t) =>
          !t.orgUnitIds?.length || t.orgUnitIds.includes(orgUnitId),
      )
    : teams;

  // Check duplicates (debounced-ish, triggered on name/email blur)
  const checkDuplicates = useCallback(async () => {
    const fn = firstName.trim();
    const ln = lastName.trim();
    invalidateDuplicateCheck();
    if (!open || !fn || !ln || submitting.current || recovery) return;

    const request = new AbortController();
    duplicateRequest.current = request;
    setCheckingDuplicates(true);
    try {
      const res = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          __checkDuplicates: true,
          firstName: fn,
          lastName: ln,
          email: email.trim() || null,
        }),
        signal: request.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (duplicateRequest.current !== request || request.signal.aborted || !res.ok) return;
      setDuplicates(Array.isArray(data.duplicates) ? data.duplicates : []);
      setDuplicateCheckDone(true);
    } catch {
      // Silent — duplicate check is advisory
    } finally {
      if (duplicateRequest.current === request) {
        duplicateRequest.current = null;
        setCheckingDuplicates(false);
      }
    }
  }, [firstName, lastName, email, open, recovery, invalidateDuplicateCheck]);

  function openProfile(personId: string) {
    router.push(`/dashboard/persons/${encodeURIComponent(personId)}`);
    router.refresh();
    onClose();
  }

  function reviewDirectory() {
    router.refresh();
    onClose();
  }

  function handleClose() {
    // A pending mutation cannot be cancelled by closing the sheet.
    if (submitting.current) return;
    if (recovery) reviewDirectory();
    else onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current || recovery) return;
    setError(null);

    const fn = firstName.trim();
    const ln = lastName.trim();
    if (!fn) { setError("Vorname ist erforderlich."); return; }
    if (!ln) { setError("Nachname ist erforderlich."); return; }
    if (submitHasAssignment && !orgUnitId) { setError("Organisationseinheit ist erforderlich."); return; }
    if (submitHasAssignment && !functionKey) { setError("Funktion ist erforderlich."); return; }
    if (submitHasAssignment && functionKey === PERSON_FUNCTIONS.OTHER && !customFunction.trim()) {
      setError("Funktionsbezeichnung ist erforderlich."); return;
    }

    submitting.current = true;
    invalidateDuplicateCheck();
    setLoading(true);
    let personId: string | null = null;
    try {
      const createRes = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: fn,
          lastName: ln,
          email: email.trim() || null,
          phone: phone.trim() || null,
          dateOfBirth: dateOfBirth || null,
          notes: notes.trim() || null,
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok) {
        // Only known validation/auth rejections allow editing and submission again.
        // Other responses might have arrived after the server persisted the person.
        if ([400, 401, 403, 422].includes(createRes.status)) {
          setError(typeof createData?.error === "string" ? createData.error : "Person konnte nicht erstellt werden.");
        } else {
          setRecovery({ kind: "create" });
        }
        return;
      }

      if (typeof createData?.person?.id !== "string" || !createData.person.id) {
        setRecovery({ kind: "create" });
        return;
      }
      const createdId: string = createData.person.id;
      personId = createdId;

      if (submitHasAssignment) {
        const assignRes = await fetch(`/api/people/${encodeURIComponent(createdId)}/assignments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orgUnitId,
            teamId: teamId || null,
            functionKey,
            customFunction: functionKey === PERSON_FUNCTIONS.OTHER ? customFunction.trim() : undefined,
            seasonId: seasonId || null,
          }),
        });
        if (!assignRes.ok) {
          setRecovery({ kind: "assignment", personId: createdId });
          return;
        }
      }
      openProfile(createdId);
    } catch {
      // Never create a second person or repeat an uncertain assignment automatically.
      setRecovery(personId ? { kind: "assignment", personId } : { kind: "create" });
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="Person hinzufügen"
      description={recovery ? undefined : "Neuen Personendatensatz im Verein anlegen."}
      footer={
        <div className="flex items-center justify-end gap-3">
          {recovery ? (
            <Button type="button" onClick={recovery.kind === "assignment"
              ? () => openProfile(recovery.personId)
              : reviewDirectory}>
              {recovery.kind === "assignment" ? "Person öffnen" : "Personenliste prüfen"}
            </Button>
          ) : <>
            <Button variant="secondary" type="button" onClick={handleClose} disabled={loading}>
              Abbrechen
            </Button>
            <Button type="submit" form="person-create-form" loading={loading}>
              <UserPlus className="h-4 w-4" />
              Person erstellen
            </Button>
          </>}
        </div>
      }
    >
      {recovery ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">{recovery.kind === "assignment" ? "Person erstellt – Zuordnung prüfen" : "Speicherstatus unklar"}</p>
          <p className="mt-1">{recovery.kind === "assignment"
            ? "Die Person wurde gespeichert. Die Zuordnung konnte nicht bestätigt werden. Öffne das Profil und prüfe die Zuordnungen, bevor du eine weitere anlegst."
            : "Die Speicherung konnte nicht bestätigt werden. Prüfe die Personenliste, bevor du die Person erneut erfasst."}</p>
        </div>
      ) : <form id="person-create-form" onSubmit={handleSubmit} className="px-1">
        <fieldset disabled={loading} className="min-w-0 space-y-6">
        {/* Error */}
        {error ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {/* Identity */}
        <div>
          <h3 className="mb-3 text-sm font-semibold text-[var(--foreground)]">
            Stammdaten
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="fca-label block" htmlFor="person-create-first">Vorname *</label>
              <input
                type="text"
                id="person-create-first"
                value={firstName}
                onChange={(e) => { setFirstName(e.target.value); invalidateDuplicateCheck(); }}
                onBlur={checkDuplicates}
                placeholder="Vorname"
                maxLength={100}
                className="fca-input"
                required
              />
            </div>
            <div>
              <label className="fca-label block" htmlFor="person-create-last">Nachname *</label>
              <input
                type="text"
                id="person-create-last"
                value={lastName}
                onChange={(e) => { setLastName(e.target.value); invalidateDuplicateCheck(); }}
                onBlur={checkDuplicates}
                placeholder="Nachname"
                maxLength={100}
                className="fca-input"
                required
              />
            </div>
          </div>
        </div>

        {/* Duplicate warning */}
        {checkingDuplicates ? (
          <p role="status" className="text-sm text-[var(--muted-foreground)]">
            Ähnliche Personen werden geprüft …
          </p>
        ) : null}
        {duplicateCheckDone && duplicates.length > 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-800">
                  Mögliche Duplikate gefunden
                </p>
                <p className="mt-0.5 text-xs text-amber-700">
                  Folgende Personen haben denselben Namen oder dieselbe E-Mail. Prüfe, ob diese Person bereits erfasst ist.
                </p>
                <ul className="mt-2 space-y-1">
                  {duplicates.map((d) => (
                    <li key={d.id}>
                      <a
                        href={`/dashboard/persons/${d.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-amber-800 hover:underline"
                      >
                        {d.name}
                        {d.email ? ` · ${d.email}` : ""}
                        {" ↗"}
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-amber-600">
                  Du kannst trotzdem fortfahren, wenn es sich um eine andere Person handelt.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {/* Contact */}
        <div>
          <h3 className="mb-3 text-sm font-semibold text-[var(--foreground)]">
            Kontakt
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="fca-label block" htmlFor="person-create-email">E-Mail</label>
              <input
                type="email"
                id="person-create-email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); invalidateDuplicateCheck(); }}
                onBlur={checkDuplicates}
                placeholder="name@example.com"
                maxLength={200}
                className="fca-input"
              />
            </div>
            <div>
              <label className="fca-label block" htmlFor="person-create-phone">Telefon</label>
              <input
                type="tel"
                id="person-create-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+41 79 000 00 00"
                maxLength={50}
                className="fca-input"
              />
            </div>
            <div>
              <label className="fca-label block" htmlFor="person-create-dob">Geburtsdatum</label>
              <input
                type="date"
                id="person-create-dob"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="fca-input"
              />
            </div>
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="fca-label block" htmlFor="person-create-notes">Notizen</label>
          <textarea
            id="person-create-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Optionale interne Notizen…"
            maxLength={1000}
            className="fca-input resize-none"
          />
        </div>

        {/* Assignment toggle */}
        {canAssign && <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[var(--foreground)]">
                Zuordnung hinzufügen
              </p>
              <p className="text-xs text-[var(--muted)]">
                Person direkt einer Organisationseinheit oder einem Team zuordnen.
              </p>
            </div>
            <NativeSwitch
              checked={addAssignment}
              onChange={(e) => setAddAssignment(e.target.checked)}
            />
          </label>

          {submitHasAssignment ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="fca-label block" htmlFor="person-create-unit">Organisationseinheit *</label>
                <select
                  id="person-create-unit"
                  value={orgUnitId}
                  onChange={(e) => { setOrgUnitId(e.target.value); setTeamId(""); }}
                  className="fca-input"
                  required
                >
                  <option value="">Bitte wählen…</option>
                  {orgUnits.map((ou) => (
                    <option key={ou.id} value={ou.id}>{ou.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="fca-label block" htmlFor="person-create-team">Team</label>
                <select
                  id="person-create-team"
                  value={teamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="fca-input"
                  disabled={!orgUnitId && filteredTeams.length === 0}
                >
                  <option value="">Kein Team (nur OrgUnit)</option>
                  {filteredTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortName ?? t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="fca-label block" htmlFor="person-create-role">Funktion *</label>
                <select
                  id="person-create-role"
                  value={functionKey}
                  onChange={(e) => { setFunctionKey(e.target.value); setCustomFunction(""); }}
                  className="fca-input"
                  required
                >
                  <option value="">Bitte wählen…</option>
                  {PERSON_FUNCTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              {functionKey === PERSON_FUNCTIONS.OTHER && (
                <div className="sm:col-span-2">
                  <label className="fca-label block" htmlFor="person-create-function">Funktionsbezeichnung *</label>
                  <input id="person-create-function" type="text" value={customFunction}
                    onChange={(e) => setCustomFunction(e.target.value)} maxLength={80}
                    required className="fca-input" />
                </div>
              )}
              {activeSeason ? (
                <div className="sm:col-span-2">
                  <label className="fca-label block" htmlFor="person-create-season">Saison</label>
                  <select
                    id="person-create-season"
                    value={seasonId}
                    onChange={(e) => setSeasonId(e.target.value)}
                    className="fca-input"
                  >
                    <option value="">Keine Saison</option>
                    <option value={activeSeason.id}>{activeSeason.name} (Aktiv)</option>
                  </select>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>}
        </fieldset>
      </form>}
    </Sheet>
  );
}
