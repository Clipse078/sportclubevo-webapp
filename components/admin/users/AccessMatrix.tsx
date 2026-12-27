"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { notifyAccessChange } from "@/components/admin/layout/AccessRefresh";
import { useRouter } from "next/navigation";
import { Search, ChevronRight, LockKeyhole, CircleCheck } from "lucide-react";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { SwitchThumb, SwitchToggle } from "@/components/ui/SwitchToggle";
import { assignUnitAccess, changeUnitScope, changeTenantAdmin, readAccessMatrix, saveAccessMatrix } from "@/lib/permissions/access-matrix-actions";
import { separateGroups } from "@/lib/permissions/access-catalog";
import { workflowRolePrerequisites, prerequisiteStateLabel, rolePrerequisiteState } from "@/lib/permissions/workflow-role-prerequisites";
import { permissionDisplayLabel } from "@/lib/roles/permission-metadata";
import { copyableRights, accessTemplates, templateDraft, differences, features, requiresSeparateReview, systemLabels, toggleSelection, type Review } from "@/lib/permissions/access-matrix";
import type { PermissionKey } from "@/lib/permissions/permissions";
import TemporaryReadEditor from "./TemporaryReadEditor";
import AccessBatchPreview from "./AccessBatchPreview";
import styles from "./AccessMatrix.module.css";

type Member = { userId: string; name: string; email: string };
type Props = { tenantId: string; users: Member[]; children: ReactNode; initialUserId?: string; initialReview?: Review };
const icons = ["team", "training", "events", "tasks", "calendar", "goal", "season", "competition", "facility", "planning", "initiative"] as const;
const views = ["Zugriffsrechte", "Effektiver Zugriff", "Verlauf"] as const;
const date = new Intl.DateTimeFormat("de-CH", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" });

const groups = separateGroups.map(group => ({
  title: group.title,
  rights: group.keys.map(key => ({ key, title: permissionDisplayLabel(key, "", group.title) })),
}));

function explainAccess(review: Review, key: PermissionKey) {
  if (!review.installed.includes(key)) return "Nicht eingerichtet";
  const active = review.current.includes(key) || review.separate.includes(key);
  const fromRole = review.inherited?.includes(key);
  if (review.individual.includes(key)) {
    if (active) return fromRole ? "Ja · Rolle und Einzelrecht" : "Ja · Einzelrecht";
    return fromRole ? "Nein · Einzelsperre hat Vorrang vor der Rolle" : "Nein · Einzelsperre";
  }
  return active ? "Ja · Rolle" : "Nein · Keine Freigabe";
}

function label(key: PermissionKey) {
  const feature = features.find(f => f.read === key || f.manage === key);
  return feature ? feature.name + " · " + (feature.read === key ? "Lesen" : "Verwalten") : key;
}

function WorkflowRolePrerequisites({ review }: { review: Review }) {
  const checks = Object.entries(workflowRolePrerequisites).map(([id, workflow]) => ({
    id, ...workflow, unmet: workflow.keys.filter(key => rolePrerequisiteState(review, key) !== "met"),
  }));
  const complete = checks.filter(check => check.unmet.length === 0).length;
  return <details className={styles.group}>
    <summary>Zusätzliche Workflow-Voraussetzungen · {complete} von {checks.length} Rollenprüfungen erfüllt</summary>
    <p>Einzelrechte können aktiv sein, ohne eine notwendige vereinsweite Rolle zu ersetzen.
      Diese Übersicht prüft nur die gespeicherten Rollenrechte, nicht den Zugriff auf einzelne Datensätze.</p>
    {checks.map(check => <div key={check.id}>
      <b>{check.label}</b>
      <small>{check.unmet.length ? "Rollenprüfung nicht erfüllt" : "Rollenprüfung erfüllt"}</small>
      {check.unmet.length > 0 && <ul className={styles.prerequisites}>
        {check.unmet.map(key => <li key={key}>
          {permissionDisplayLabel(key, "", "")} · {prerequisiteStateLabel[rolePrerequisiteState(review, key)]}
        </li>)}
      </ul>}
      <small>{check.note}</small>
    </div>)}
  </details>;
}

function DomainCapabilities({ review }: { review: Review }) {
  const capabilities = review.domainCapabilities;
  if (!capabilities) return null;
  const { sponsoring, sponsorMessages, communication, templates, inboxOperations, mailboxSettings, directMessageScope, clubEventAudience, finance, consent, legacyAdministratorRule } = capabilities;
  const rows = [
    ["Sponsoring · Lesen", sponsoring.canViewSponsorData],
    ["Sponsoring · Verwalten", sponsoring.canManageSponsorData],
    ["Sponsor-Nachrichten · Lesen", sponsorMessages.canView],
    ["Sponsor-Nachrichten · Entwerfen & Antworten", sponsorMessages.canSend],
    ["Kommunikation · Lesen", communication.canView],
    ["Mitteilungen & Kampagnen · Entwürfe verwalten", communication.canManageDrafts],
    ["Empfängerbezogene Auswertung · Separates Zugriffsrecht", communication.canViewEngagementDetail],
    ["Vorlagen · Lesen", templates.canView],
    ["Vorlagen · Verwalten", templates.canManage],
    ["Posteingang · Lesen", inboxOperations.canView],
    ["Posteingang · Verwalten", inboxOperations.canManage],
    ["Posteingang · Antworten", inboxOperations.canReply],
    ["Postfach-Einstellungen · Separates Zugriffsrecht", mailboxSettings.canView],
    ["Veranstaltungen · Zielgruppen lesen", clubEventAudience.canView],
    ["Veranstaltungen · Zielgruppen verwalten", clubEventAudience.canManage],
    [directMessageScope === "SCOPED" ? "Direktnachrichten · Nur berechtigter Bereich" : "Direktnachrichten · Vereinsweiter Bereich", directMessageScope !== "NONE"],
    ...(consent ? [
      ["Einwilligungen · Einladungen vorbereiten / prüfen", consent.campaign],
      ["Einwilligungen · Vertretungsberechtigung prüfen", consent.reviewAuthority],
      ["Einwilligungen · Eigene Antwortkontakte prüfen", consent.reviewSelfRoute],
      ["Einwilligungen · CSV-Kontaktzuordnung", consent.bindCsvRoute],
      ["Einwilligungen · Versandverlauf lesen", consent.campaignAudit],
      ["Einwilligungen · Vorlagen freigeben", consent.approveTemplate],
      ["Einwilligungen · Entscheidungen dokumentieren", consent.recordDecision],
    ] as const : []),
    ...(finance ? [
      ["Finanzen · Übersicht", finance.workspace],
      ["Budget · Lesen", finance.budget],
      ["Budget · Bearbeiten", finance.budgetManage],
      ["Budget · Genehmigen", finance.budgetApprove],
      ["Ist-Zahlen · Lesen", finance.actual],
      ["Ist-Zahlen · Bearbeiten", finance.actualManage],
      ["Prognose · Lesen", finance.forecast],
      ["Prognose · Bearbeiten", finance.forecastManage],
      ["Verpflichtungen · Lesen", finance.commitments],
      ["Verpflichtungen · Bearbeiten", finance.commitmentsManage],
      ["Verpflichtungen · Einreichen", finance.commitmentsSubmit],
      ["Verpflichtungen · Genehmigen", finance.commitmentsApprove],
      ["Verpflichtungen · Freigaberegel lesen", finance.commitmentPolicyRead],
      ["Verpflichtungen · Freigaberegel bearbeiten", finance.commitmentPolicyManage],
      ["Rechnungen / Bank · Administration", finance.invoices],
      ["Sponsoring-Abrechnung · Anfragen prüfen", finance.sponsorInvoiceReview],
      ["Sponsoring-Abrechnung · Rechnungen erstellen", finance.sponsorInvoiceIssue],
      ["Kontenstruktur · Bearbeiten", finance.structure],
      ["Veröffentlichte Berichte · Lesen", finance.publications],
      ["Berichte · Veröffentlichen", finance.publish],
      ["Berichte · Freigeben", finance.share],
      ["Berichte · Zustellen", finance.distribute],
      ["Berichtsfreigaben · Widerrufen", finance.revokeShare],
    ] as const : []),
  ] as const;
  return <details className={styles.group}>
    <summary>Modulzugriff · {rows.filter(([,allowed]) => allowed).length} von {rows.length} Funktionen</summary>
    <p>Aus den gespeicherten Rechten und den aktuellen Modulregeln. Kein Zugriff auf einzelne Akten,
      Empfänger oder Dokumente und keine Versandfreigabe.</p>
    {legacyAdministratorRule && <p>Eine bestehende Administratorregel kann weitere Modulrechte ergeben.
      Individuelle Sperren bleiben verbindlich.</p>}
    {finance?.legacyDirectActions?.length ? <p>
      Bestehende Direktrechte ohne den passenden sichtbaren Arbeitsbereich: {finance.legacyDirectActions.map(key=>({
        settings:"Finanzkonfiguration bearbeiten",
        structure:"Kontenstruktur bearbeiten",
        commitmentsManage:"Verpflichtungen bearbeiten",
        commitmentsSubmit:"Verpflichtungen einreichen",
        commitmentsApprove:"Verpflichtungen genehmigen",
      }[key])).join(", ")}. Bitte Berechtigungen einzeln prüfen. Es wurden keine Rechte automatisch geändert.
    </p> : null}
    {finance?.sourceLimited && <p>Einzelne Finanzzahlen sind gesperrt. Abgeleitete Prognosen und
      unveränderliche Berichtsstände können deshalb ebenfalls gesperrt sein. Andere Finanzrechte bleiben erhalten.</p>}
    {rows.map(([name, allowed]) => <div key={name}>
      <b>{name}</b><small>{allowed ? "Modulregel erlaubt" : "Modulregel verweigert"}
        {((name.startsWith("Empfängerbezogene") && communication.engagementDetailDenied) ||
          (name.startsWith("Postfach-Einstellungen") && mailboxSettings.denied) ||
          (name === "Sponsor-Nachrichten · Entwerfen & Antworten" && sponsorMessages.replyDenied) ||
          (name === "Posteingang · Antworten" && inboxOperations.replyDenied) ||
          (name === "Posteingang · Verwalten" && inboxOperations.manageDenied)) && " · Explizite Einzelsperre"}
      </small>
    </div>)}
    <small>Veröffentlichung, Zustellung, Datenschutz, Fallfreigabe und Dokumentenscan bleiben eigene Prüfungen.</small>
  </details>;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join("").toUpperCase();
}

function CopyRights({ users, review, draft, apply }: {
  users: Member[]; review: Review; draft: PermissionKey[]; apply: (keys: PermissionKey[]) => void;
}) {
  const [source, setSource] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const additions = source ? copyableRights(review, draft, source) : [];
  const next = templateDraft(review, draft, additions);

  async function inspect(userId: string) {
    setSource(undefined);
    setMessage("");
    if (!userId) return;
    setBusy(true);
    try {
      const result = await readAccessMatrix(review.tenantId, userId);
      if ("error" in result || result.review.userId !== userId || result.review.tenantId !== review.tenantId) {
        setMessage("Diese Auswahl ist nicht verfügbar.");
      } else setSource(result.review);
    } catch {
      setMessage("Rechte konnten nicht geladen werden.");
    } finally { setBusy(false); }
  }

  return <details className={styles.group}>
    <summary>Rechte von einer Person übernehmen</summary>
    <p>Nur zusätzliche Vereinsrechte. Rollen, Teamzuweisungen, sensible Rechte und gesperrte Bereiche bleiben unverändert.</p>
    <label className={styles.search}>
      <select aria-label="Vorlage von Person" disabled={busy} defaultValue=""
        style={{ width: "100%", minWidth: 0 }} onChange={e => void inspect(e.target.value)}>
        <option value="">Person auswählen</option>
        {users.filter(u => u.userId !== review.userId).map(u =>
          <option key={u.userId} value={u.userId}>{u.name} · {u.email}</option>)}
      </select>
    </label>
    <p role="status">{busy ? "Rechte werden geladen …" : message ||
      (source && !next ? "Keine weiteren übertragbaren Rechte." : "")}</p>
    {next && <div>
      <ul>{additions.map(key => <li key={key}>{label(key)}</li>)}</ul>
      <button type="button" onClick={() => apply(next)}>Auswahl zum Entwurf hinzufügen</button>
    </div>}
  </details>;
}

export default function AccessMatrix({ users, tenantId, children, initialUserId, initialReview }: Props) {
  const initialMember = users.find(u => u.userId === initialUserId);
  const initialAccess = initialMember && initialReview?.userId === initialMember.userId &&
    initialReview.tenantId === tenantId ? initialReview : undefined;
  const [open, setOpen] = useState(!!initialMember);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(30);
  const [selectedMember, setMember] = useState<Member|undefined>(initialMember);
  const [selectedReview, setReview] = useState<Review|undefined>(initialAccess);
  const member = selectedMember ? users.find(u => u.userId === selectedMember.userId) : undefined;
  const review = member && selectedReview?.userId === member.userId && selectedReview.tenantId === tenantId
    ? selectedReview : undefined;
  const [draft, setDraft] = useState<PermissionKey[]>(initialAccess?.current??[]);
  const [view, setView] = useState<typeof views[number]>("Zugriffsrechte");
  const [options, setOptions] = useState<{
    units: { id: string; name: string }[]; roles: { id: string; name: string; keys: PermissionKey[] }[]; catalogue: string;
  }>();
  const [unitId, setUnitId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [descendants, setDescendants] = useState(false);
  const chosenRole = options?.roles.find(role => role.id === roleId);
  const chosenUnit = options?.units.find(unit => unit.id === unitId);
  const [temporary, setTemporary] = useState(false);
  const [unitPreview, setUnitPreview] = useState<{ id: string; remove: boolean }>();
  const [rolePreview, setRolePreview] = useState<{
    role: "USER" | "TENANT_ADMIN"; revision: string; added: string[]; removed: string[];
  }>();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(initialMember&&!initialAccess?"Zugriff nicht verfügbar. Bitte Berechtigungen und Vereinsauswahl prüfen.":"");
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const [rightsSearch, setRightsSearch] = useState("");
  const matches = useMemo(() => {
    const q = rightsSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.map(group => ({
      ...group,
      rights: group.rights.filter(r => (group.title + " " + r.title).toLowerCase().includes(q)),
    })).filter(g => g.rights.length > 0);
  }, [rightsSearch]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(u => (u.name + " " + u.email).toLowerCase().includes(q))
      .sort((a,b)=>Number(b.userId===initialMember?.userId)-Number(a.userId===initialMember?.userId));
  }, [users, search, initialMember?.userId]);

  const diff = review && differences(review, draft);
  const count = diff ? diff.added.length + diff.removed.length : 0;

  async function request(target: Member, saving = false, proposal?: { revision: string; keys: readonly PermissionKey[] }) {
    if (pending) return;
    setPending(true);
    setRolePreview(undefined);
    setMember(target);
    setRightsSearch("");
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    setError("");
    setSaved(false);
    setConfirm(false);
    setUnitPreview(undefined);
    setView("Zugriffsrechte");
    setReview(undefined);
    try {
      const response = saving && review
        ? await saveAccessMatrix(tenantId, target.userId, review.revision, draft)
        : await readAccessMatrix(tenantId, target.userId);
      if ("error" in response) return setError(response.error);
      if (response.review.userId !== target.userId || response.review.tenantId !== tenantId) {
        return setError("Auswahl hat sich geändert. Bitte neu laden.");
      }
      const fresh = response.review;
      const proposed = proposal && fresh.revision === proposal.revision && fresh.role === "USER"
        ? templateDraft(fresh, fresh.current, proposal.keys) : null;
      if (proposal && !proposed) return setError("Rechte geändert. Bitte die Vorschau erneut prüfen.");
      setReview(fresh);
      setDraft(proposed ?? fresh.current);
      if (saving) {
        setSaved(true);
        notifyAccessChange();
        router.refresh();
      }
    } catch {
      setError("Keine Bestätigung erhalten. Bitte zuerst neu laden.");
    } finally {
      setPending(false);
    }
  }

  async function assignUnit() {
    if (!review?.canAssignUnit || !member || pending || count) return;
    setPending(true);
    setUnitPreview(undefined);
    setSaved(false);
    setError("");
    try {
      const result = await assignUnitAccess(tenantId, member.userId, review.revision,
        options ? { unitId, roleId, descendants, catalogue: options.catalogue } : null);
      setOptions(undefined);
      if ("error" in result) {
        setReview(undefined);
        setError(result.error ?? "Zuweisung nicht bestätigt. Bitte neu laden.");
      } else if ("options" in result) {
        setUnitId("");
        setRoleId("");
        setDescendants(false);
        setOptions(result.options);
      } else if (result.review.userId === member.userId && result.review.tenantId === tenantId) {
        setReview(result.review);
        setDraft(result.review.current);
        setSaved(true);
        notifyAccessChange();
        router.refresh();
      } else {
        setReview(undefined);
        setError("Auswahl geändert. Bitte neu laden.");
      }
    } catch {
      setOptions(undefined);
      setReview(undefined);
      setError("Zuweisung nicht bestätigt. Bitte neu laden.");
    } finally { setPending(false); }
  }

  async function saveScope(id: string, includeChildren: boolean | "remove") {
    if (!review || !member || pending || count || unitPreview?.id !== id || unitPreview.remove !== (includeChildren === "remove")) return;
    setPending(true);
    setUnitPreview(undefined);
    setSaved(false);
    try {
      const result = await changeUnitScope(tenantId, member.userId, review.revision, id, includeChildren);
      if ("error" in result || result.review.userId !== member.userId || result.review.tenantId !== tenantId) {
        setReview(undefined);
        setError("error" in result ? result.error : "Bitte neu laden.");
        return;
      }
      setReview(result.review);
      setDraft(result.review.current);
      setSaved(true);
      notifyAccessChange();
      router.refresh();
    } catch {
      setReview(undefined);
      setError("Geltungsbereich nicht bestätigt. Bitte neu laden.");
    } finally { setPending(false); }
  }

  async function changeRole() {
    if (pending || !review?.canChangeAdmin || !member || count) return;
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const result = await changeTenantAdmin(tenantId, member.userId, review.revision, rolePreview?.revision ?? null);
      if ("error" in result) {
        setRolePreview(undefined);
        setReview(undefined);
        setError(result.error);
      } else if ("preview" in result) {
        setRolePreview(result.preview);
      } else {
        setRolePreview(undefined);
        setReview(undefined);
        notifyAccessChange();
        router.refresh();
        const fresh = await readAccessMatrix(tenantId, member.userId);
        if ("error" in fresh || fresh.review.userId !== member.userId || fresh.review.tenantId !== tenantId ||
            fresh.review.role !== rolePreview?.role) {
          setError("Rollenwechsel gespeichert. Bitte neu laden.");
          return;
        }
        setReview(fresh.review);
        setDraft(fresh.review.current);
        setSaved(true);
      }
    } catch {
      setRolePreview(undefined);
      setReview(undefined);
      setError("Rollenwechsel nicht bestätigt. Bitte neu laden.");
    } finally { setPending(false); }
  }

  return <>
    <div className={styles.mode}>
      <button type="button" aria-pressed={!open} disabled={pending || temporary || !!options || !!rolePreview || count > 0}
        onClick={() => { setOpen(false); setReview(undefined); setMember(undefined); setError(""); }}>Konten & Einladungen</button>
      <button type="button" aria-pressed={open} onClick={() => setOpen(true)}>Zugriffsrechte</button>
    </div>
    <div hidden={open}>{children}</div>
    {open && <section className={styles.layout} aria-label="Benutzer & Zugriffsrechte">
      <div className={styles.directory}>
        <div hidden={pending || temporary || !!options || !!rolePreview || count > 0}><AccessBatchPreview key={tenantId} users={users} tenantId={tenantId}
          onReview={(person, revision, keys) => void request(person, false, { revision, keys })} /></div>
        <label className={styles.search}><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Benutzer suchen" placeholder="Benutzer suchen" value={search}
            onChange={e => { setSearch(e.target.value); setLimit(30); }} />
        </label>
        <div className={styles.meta}>Aktive Konten · {filtered.length}</div>
        <div className={styles.list}>
          {filtered.slice(0, limit).map(u => <button type="button" key={u.userId}
            disabled={pending || temporary || !!options || !!rolePreview || count > 0} aria-pressed={u.userId === member?.userId}
            onClick={() => void request(u)}>
            <span className={styles.avatar} aria-hidden="true">{initials(u.name)}</span>
            <span><strong>{u.name}</strong><small>{u.email}</small></span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>)}
          {!filtered.length && <p>Keine passenden Konten.</p>}
          {filtered.length > limit && <button type="button" onClick={() => setLimit(limit + 30)}>Weitere anzeigen</button>}
        </div>
      </div>
      <div className={styles.detail} aria-busy={pending}>
        {!member && <div className={styles.blank}><ProductDomainSceIcon name="team-management" size={32} />
          <h2>Benutzer auswählen</h2><p>Vereinsweite Rechte prüfen und gezielt anpassen.</p></div>}
        {member && <header className={styles.identity}>
          <span className={styles.avatar} aria-hidden="true">{initials(member.name)}</span>
          <div><h2 tabIndex={-1} ref={heading}>{member.name}</h2><small>{member.email}</small></div>
          {review && <div><small>Systemrolle</small><strong>{systemLabels[review.role]}</strong></div>}
        </header>}
        {pending && <p role="status">Rechte werden geprüft …</p>}
        {error && member && <div className={styles.feedback}><p role="alert">{error}</p>
          <button type="button" onClick={() => void request(member)}>Neu laden</button></div>}
        {rolePreview && member && review && <div className={styles.summary}>
          <h2>Rollenwechsel prüfen</h2>
          <p>{member.name} · {systemLabels[review.role]} → {systemLabels[rolePreview.role]}</p>
          <p>Nur für diesen Verein. Bestehende Einzelrechte und Teamzuordnungen bleiben erhalten.</p>
          {!rolePreview.added.length && !rolePreview.removed.length && <p>Die effektiven Vereinsrechte bleiben gleich.</p>}
          {rolePreview.added.map(key => <div key={key}>Neu · {permissionDisplayLabel(key, key, "Verein")}</div>)}
          {rolePreview.removed.map(key => <div key={key}>Entfällt · {permissionDisplayLabel(key, key, "Verein")}</div>)}
          <button type="button" disabled={pending} onClick={() => setRolePreview(undefined)}>Abbrechen</button>
          <button type="button" disabled={pending} onClick={() => void changeRole()}>Rollenwechsel bestätigen</button>
        </div>}
        {options && !pending && member && <div className={styles.summary}>
          <h2>Bereich zuweisen</h2>
          {options.roles.length && options.units.length ? <>
            <label className={styles.search}>
              <select aria-label="Organisationseinheit" style={{ width: "100%", minWidth: 0 }} value={unitId}
                onChange={e => { setUnitId(e.target.value); setDescendants(false); }}>
                <option value="">Organisationseinheit auswählen</option>
                {options.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select>
            </label>
            <label className={styles.search}>
              <select aria-label="Berechtigungsprofil" style={{ width: "100%", minWidth: 0 }} value={roleId}
                onChange={e => { setRoleId(e.target.value); setDescendants(false); }}>
                <option value="">Berechtigungsprofil auswählen</option>
                {options.roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
            </label>
            {chosenUnit && chosenRole && <>
              <SwitchToggle id="access-unit-descendants" label="Untereinheiten einbeziehen"
                checked={descendants} onChange={setDescendants} />
              <p>{member.name} · {chosenRole.name} · {chosenUnit.name}
                {descendants ? " inklusive Untereinheiten" : " · nur diese Einheit"}</p>
              <ul>{chosenRole.keys.map(key => <li key={key}>{label(key)}</li>)}</ul>
              <p>Vereinsweite Rechte bleiben unverändert.</p>
              <button type="button" onClick={() => void assignUnit()}>Zuweisung bestätigen</button>
            </>}
          </> : <p>Keine passenden aktiven Einheiten oder übertragbaren Profile verfügbar.</p>}
          <button type="button" onClick={() => setOptions(undefined)}>Abbrechen</button>
        </div>}
        {temporary && review && member && <TemporaryReadEditor key={review.revision}
          review={review} name={member.name} onClose={() => setTemporary(false)}
          onSaved={() => {
            setTemporary(false);
            notifyAccessChange();
            router.refresh();
            setSaved(true);
          }} />}
        {!temporary && !options && !rolePreview && !pending && review && member && diff && <>
          {!confirm && <div className={styles.tabs}>{views.map(v => <button key={v} type="button"
            aria-pressed={view === v} onClick={() => { setUnitPreview(undefined); setView(v); }}>{v}</button>)}</div>}
          {saved && <p role="status"><CircleCheck aria-hidden="true" size={16} /> Änderungen gespeichert</p>}
          {confirm ? <div className={styles.summary}>
            <h2 ref={summary} tabIndex={-1}>Änderungen prüfen</h2>
            <p>Diese Ausnahmen gelten für {member.name} im gesamten Verein und bleiben bei einem Teamwechsel bestehen.</p>
            {diff.added.map(r => <div key={r.permission}>Erlauben · {label(r.permission)}</div>)}
            {diff.removed.map(r => <div key={r.permission}>Verweigern · {label(r.permission)}</div>)}
            <p>Einzelrechte haben Vorrang vor den Rollenvorgaben.</p>
          </div> : view === views[0] ? <>
            {review.temporaryReads && review.role === "USER" && !count &&
              <button type="button" onClick={() => { setSaved(false); setTemporary(true); }}>Leserecht befristen</button>}
            {review.canAssignUnit && !count && <button type="button" onClick={() => void assignUnit()}>Bereich zuweisen</button>}
            {review.canChangeAdmin && !count && <button type="button" onClick={() => void changeRole()}>
              {review.role === "USER" ? "Tenant Admin zuweisen" : "Tenant Admin entziehen"}
            </button>}
            <p className={styles.scope}><LockKeyhole size={15} aria-hidden="true" />
              {review.editable.length ? "Vereinsweit · Verwalten umfasst Lesen. Teamzuordnungen bleiben unverändert." : "Vereinsweit · Dieses Konto ist hier schreibgeschützt."}
            </p>
            {review.editable.length > 0 && <details className={styles.group}>
              <summary>Vorlagen für Leserechte</summary>
              <p>Vereinsweit · Die Vorlage ergänzt nur den Entwurf. Bestehende Rechte bleiben erhalten.</p>
              {accessTemplates.map(template => {
                const next = templateDraft(review, draft, template.keys);
                const complete = template.keys.every(key => draft.includes(key));
                return <div key={template.name}>
                  <b>{template.name}</b>
                  <p>{template.keys.map(label).join(" · ")}</p>
                  {next ? <button type="button" aria-label={template.name + " zum Entwurf hinzufügen"}
                    onClick={() => { setDraft(next); setSaved(false); }}>Zum Entwurf hinzufügen</button>
                    : <small>{complete ? "Im Entwurf enthalten" : "Gesperrte oder abgewählte Rechte"}</small>}
                </div>;
              })}
            </details>}
            {review.role === "USER" && review.editable.length > 0 &&
              <CopyRights key={review.revision} users={users} review={review} draft={draft}
                apply={keys => { setDraft(keys); setSaved(false); }} />}
            <div className={styles.row}><strong>Bereich</strong><strong>Lesen</strong><strong>Verwalten</strong><strong>Geltungsbereich</strong></div>
            {features.map((feature, i) => <div className={styles.row} key={feature.read}>
              <span><ProductDomainSceIcon name={icons[i]} /><span><b>{feature.name}</b>
                {requiresSeparateReview.includes(feature.manage) && <small>Verwalten: separate Prüfung wegen Mitteilungsversand</small>}
              </span></span>
              {[feature.read, feature.manage].map(key => {
                const next = toggleSelection(review, draft, key);
                return <span key={key}><SwitchThumb id={"access-" + key} aria-label={label(key)}
                  checked={draft.includes(key)} disabled={!next}
                  onChange={() => { if (next) { setDraft(next); setSaved(false); } }} /></span>;
              })}
              <span>Verein</span>
            </div>)}
            {review.editable.length > 0 && review.editable.length < features.length * 2 &&
              <p>Gesperrte Rechte können Sie nicht weitergeben.</p>}
          </> : view === views[1] ? <div className={styles.summary}>
            <h2>Gespeicherte Vereinsrechte</h2>
            <p>Ohne Entwurf. Teamrechte und vertrauliche Fallzugriffe werden separat geprüft.</p>
            <DomainCapabilities review={review} />
            <WorkflowRolePrerequisites review={review} />
            {!!review.unavailableScopedAssignments && <p role="status" className={styles.scopeWarning}>
              {review.unavailableScopedAssignments} {review.unavailableScopedAssignments===1?"Bereichszuordnung ist":"Bereichszuordnungen sind"} wegen einer ungültigen oder inaktiven Hierarchie nicht wirksam. Bestehende Zuweisungen bleiben erhalten.
            </p>}
            {review.scopedAssignments && review.scopedAssignments.length > 0 && <details className={styles.group}>
              <summary>Zuordnungen zu Organisationseinheiten · {review.scopedAssignments.length}</summary>
              <p>Diese Zuordnungen gelten nur im angegebenen Bereich. Sie erteilen keine vereinsweiten Rechte.</p>
              {review.scopedAssignments.map((assignment, i) => <div key={i}><b>{assignment.unit}</b>
                <small>{assignment.includesChildren ? "Inklusive Untereinheiten" : "Nur diese Einheit"}</small>
                {assignment.edit && !count && <div>
                  <b>{assignment.edit.roleName}</b>
                  {unitPreview?.id === assignment.edit.id ? <>
                    <p>{unitPreview.remove
                      ? "Nur diese Zuweisung wird entfernt. Rechte aus anderen Zuweisungen bleiben erhalten."
                      : assignment.includesChildren
                      ? "Diese Zuweisung gilt künftig nur für die gewählte Einheit."
                      : "Diese Zuweisung gilt künftig auch für alle Untereinheiten."}</p>
                    <ul>{assignment.edit.keys.map(key => <li key={key}>{label(key)}</li>)}</ul>
                    <button type="button" onClick={() => setUnitPreview(undefined)}>Abbrechen</button>
                    <button type="button" onClick={() => void saveScope(assignment.edit!.id, unitPreview.remove ? "remove" : !assignment.includesChildren)}>
                      {unitPreview.remove ? "Entfernen bestätigen" : "Geltungsbereich bestätigen"}
                    </button>
                  </> : <><button type="button" onClick={() => setUnitPreview({ id: assignment.edit!.id, remove: false })}>
                    {assignment.includesChildren ? "Auf diese Einheit beschränken" : "Untereinheiten einbeziehen"}
                  </button>
                  <button type="button" onClick={() => setUnitPreview({ id: assignment.edit!.id, remove: true })}>
                    Zuweisung entfernen
                  </button></>}
                </div>}
              </div>)}
            </details>}
            {features.map(f => <div key={f.read}><b>{f.name}</b>
              {[f.read, f.manage].map(k => <small key={k}>
                {k === f.read ? "Lesen" : "Verwalten"} · {explainAccess(review, k)}
                {requiresSeparateReview.includes(k) && " · Mitteilungsversand separat prüfen"}
              </small>)}
            </div>)}
            <h2>Separate Rechte</h2>
            <p>Diese Rechte werden unabhängig geprüft und hier nicht geändert.</p>
            <label className={styles.search}><Search size={17} aria-hidden="true" />
              <input type="search" aria-label="Separate Rechte suchen" placeholder="Separate Rechte suchen"
                value={rightsSearch} onChange={e => setRightsSearch(e.target.value)} />
            </label>
            {!matches.length && <p>Keine passenden Rechte.</p>}
            {matches.map(({ title, rights }) => <details className={styles.group}
              key={title + (rightsSearch.trim() ? "-search" : "")} open={rightsSearch.trim() ? true : undefined}>
              <summary>{title} · {rights.filter(r => review.separate.includes(r.key)).length} von {rights.length} aktiv</summary>
              {rights.map(r => <div key={r.key}><b>{r.title}</b>
                <small>{explainAccess(review, r.key)}</small>
              </div>)}
            </details>)}
          </div> : <div className={styles.summary}>
            <h2>Änderungen in dieser Ansicht</h2>
            <p>Letzte zehn gespeicherte Anpassungen · Zeit in Zürich</p>
            {!review.history.length && <p>Noch keine Änderungen.</p>}
            {review.history.map((item, i) => <div key={i}>
              <b>{date.format(new Date(item.time))} · {item.byMe ? "Von mir" : "Andere Person"}</b>
              {item.added.map(k => <small key={k}>Erlaubt · {label(k)}</small>)}
              {item.removed.map(k => <small key={k}>Verweigert · {label(k)}</small>)}
            </div>)}
          </div>}
          {count > 0 && <footer className={styles.footer}>
            <strong role="status">{count} {count === 1 ? "Änderung" : "Änderungen"}</strong>
            <button type="button" onClick={() => confirm ? setConfirm(false) : setDraft(review.current)}>{confirm ? "Zurück" : "Verwerfen"}</button>
            <button type="button" className={styles.primary}
              onClick={() => {
                if (confirm) return void request(member, true);
                setConfirm(true);
                requestAnimationFrame(() => summary.current?.focus());
              }}>
              {confirm ? "Verbindlich speichern" : "Änderungen prüfen"}</button>
          </footer>}
        </>}
      </div>
    </section>}
  </>;
}
