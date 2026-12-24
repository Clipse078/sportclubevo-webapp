"use client";

import { useRouter } from "next/navigation";
import { Building2, ReceiptText } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { SectionCard } from "@/components/ui/page";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { SponsorLogoUpload } from "@/components/admin/sponsoring/SponsorLogoUpload";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { EMPTY_SPONSOR_BILLING_ADDRESS, formatSponsorBillingAddress, readSponsorCompanyFields, SPONSOR_COMPANY_FORM_KEYS, type SponsorBillingAddress } from "@/lib/sponsoring/sponsor-billing-details";
import { SponsorBillingFields } from "./SponsorBillingFields";
import { SponsorCompanyFields } from "./SponsorCompanyFields";
import { SponsorLabelPills, SponsorLabelsField } from "./SponsorLabelsField";
import { getSponsorLabelColor, sponsorLabelKey, type SponsorLabelColor, type SponsorLabelColorChange, type SponsorLabelColors } from "@/lib/sponsoring/sponsor-labels";
import {
  SponsorContractsSection,
  type SponsorContractRow,
} from "@/components/admin/sponsoring/SponsorContractsSection";

type CategoryOption = { id: string; name: string };

type ContactRow = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  isPrimary: boolean;
};

type OrganisationDetail = {
  id: string;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  notes: string | null;
  websiteUrl?: string | null;
  companyStreet?: string | null;
  companyPostalCode?: string | null;
  companyCity?: string | null;
  companyCountry?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  invoiceAddress?: string | null;
  invoiceAddressSameAsCompany?: boolean;
  invoiceBillingAddress?: SponsorBillingAddress;
  invoiceEmail?: string | null;
  labels?: string[];
  logoUrl: string | null;
  categoryId: string | null;
  category: { id: string; name: string } | null;
  contacts: ContactRow[];
};

type Props = {
  revision?: string;
  locale?: string | null;
  organisation: OrganisationDetail;
  categories: CategoryOption[];
  labelOptions?: string[];
  labelColors?: SponsorLabelColors;
  contracts: SponsorContractRow[];
  canManage: boolean;
};

export function SponsorOrganisationWorkspace({
  locale,
  revision,
  organisation,
  categories,
  labelOptions = [],
  labelColors = {},
  contracts,
  canManage,
}: Props) {
  const router = useRouter();
  const addContact = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // The directory links straight to this form, including during client navigation.
    function revealContact() {
      if (window.location.hash !== "#neuer-kontakt" || !addContact.current) return;
      addContact.current.open = true;
      addContact.current.querySelector("input")?.focus();
    }
    revealContact();
    window.addEventListener("hashchange", revealContact);
    return () => window.removeEventListener("hashchange", revealContact);
  }, [canManage, organisation.id]);
  const organisationEditor = useRef<HTMLDetailsElement>(null);
  const persisted = {
    name: organisation.name,
    categoryId: organisation.categoryId ?? "",
    notes: organisation.notes ?? "",
    ...readSponsorCompanyFields(organisation),
    invoiceAddress: organisation.invoiceAddress ?? "",
    invoiceAddressSameAsCompany: organisation.invoiceAddressSameAsCompany ?? false,
    invoiceBillingAddress: organisation.invoiceBillingAddress ?? EMPTY_SPONSOR_BILLING_ADDRESS,
    invoiceEmail: organisation.invoiceEmail ?? "",
  };
  const [orgForm, setOrgForm] = useState(persisted);
  const [base, setBase] = useState({form:persisted, revision, labels:organisation.labels ?? []});
  const [refreshing, startRefresh] = useTransition();
  const orgInFlight = useRef(false);
  const [labelDraft, setLabelDraft] = useState(organisation.labels ?? []);
  const [labelsChanged, setLabelsChanged] = useState(false);
  const [colorChanges, setColorChanges] = useState<SponsorLabelColorChange[]>([]);
  const colorDraft = { ...labelColors, ...Object.fromEntries(colorChanges.map(change => [sponsorLabelKey(change.label), change.color])) };

  function changeLabelColor(label: string, color: SponsorLabelColor) {
    setColorChanges(previous => {
      const next = previous.filter(change => sponsorLabelKey(change.label) !== sponsorLabelKey(label));
      return color === getSponsorLabelColor(labelColors, label) ? next : [...next, { label, color }];
    });
  }

  function changeLabels(labels: string[]) {
    const keys = new Set(labels.map(sponsorLabelKey));
    setLabelDraft(labels);
    setLabelsChanged(true);
    setColorChanges(previous => previous.filter(change => keys.has(sponsorLabelKey(change.label))));
  }
  const [orgError, setOrgError] = useState<string | null>(null);
  const [saving, setOrgSaving] = useState(false);
  const orgSaving = saving || refreshing;
  const [confirmReset, setConfirmReset] = useState(false);
  const assignmentChanged = labelsChanged && (labelDraft.length !== base.labels.length ||
    labelDraft.some((label, index) => label !== base.labels[index]));
  const orgDirty = canManage && (assignmentChanged || colorChanges.length > 0 ||
    (Object.keys(orgForm) as (keyof typeof orgForm)[]).some(key => key === "invoiceBillingAddress"
      ? !orgForm.invoiceAddressSameAsCompany && orgForm[key] !== base.form[key] &&
        JSON.stringify(orgForm[key]) !== JSON.stringify(base.form[key])
      : orgForm[key] !== base.form[key]));
  const changed = base.revision !== revision;
  function resetOrganisation() {
    setBase({form:persisted, revision, labels:organisation.labels ?? []});
    setOrgForm(persisted);
    setLabelDraft(organisation.labels ?? []);
    setLabelsChanged(false);
    setColorChanges([]);
    setConfirmReset(false);
    setOrgError(null);
  }
  // A background conversation refresh must never replace edits in another panel.
  if (!orgDirty && changed && !orgSaving) resetOrganisation();
  if (!orgDirty && confirmReset) setConfirmReset(false);
  const unsaved = orgDirty || saving;

  const [contactForm, setContactForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    isPrimary: false,
  });
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSaving, setContactSaving] = useState(false);
  const contactInFlight = useRef(false);
  const [uncertainCreate, setUncertainCreate] = useState(false);
  const [original, setOriginal] = useState<ContactRow | null>(null);

  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const contactTrigger = useRef<HTMLButtonElement | null>(null);
  const contactEditor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editingContactId) contactEditor.current?.querySelector("input")?.focus();
    else contactTrigger.current?.focus();
  }, [editingContactId]);
  const [editContactForm, setEditContactForm] = useState<ContactRow | null>(null);

  async function saveOrganisation() {
    if (!orgDirty || changed || orgSaving || orgInFlight.current || confirmReset) return;
    orgInFlight.current = true;
    setOrgSaving(true);
    setOrgError(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`/api/sponsoring/organisations/${organisation.id}`, {
        method: "PATCH",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedRevision: base.revision,
          ...(orgForm.name!==organisation.name?{name:orgForm.name}:{}),
          ...(orgForm.categoryId !== base.form.categoryId ? {categoryId: orgForm.categoryId || null} : {}),
          ...(orgForm.notes !== base.form.notes ? {notes: orgForm.notes.trim() ? orgForm.notes : null} : {}),
          ...Object.fromEntries(SPONSOR_COMPANY_FORM_KEYS.filter(key => orgForm[key] !== (organisation[key] ?? "")).map(key => [key, orgForm[key]])),
          ...(orgForm.invoiceAddress !== (organisation.invoiceAddress ?? "") ? { invoiceAddress: orgForm.invoiceAddress } : {}),
          ...(orgForm.invoiceAddressSameAsCompany !== (organisation.invoiceAddressSameAsCompany ?? false) ? {invoiceAddressSameAsCompany:orgForm.invoiceAddressSameAsCompany} : {}),
          ...(!orgForm.invoiceAddressSameAsCompany && JSON.stringify(orgForm.invoiceBillingAddress) !== JSON.stringify(organisation.invoiceBillingAddress ?? EMPTY_SPONSOR_BILLING_ADDRESS) ? { invoiceBillingAddress: orgForm.invoiceBillingAddress } : {}),
          ...(orgForm.invoiceEmail !== (organisation.invoiceEmail ?? "") ? { invoiceEmail: orgForm.invoiceEmail } : {}),
          ...(assignmentChanged ? { labels: labelDraft } : {}),
          ...(colorChanges.length ? { labelColorChanges: colorChanges } : {}),
        }),
      });
      const data = await res.json();
      if (controller.signal.aborted || res.redirected || res.status >= 500) throw new Error();
      if (!res.ok) {
        setOrgError(typeof data?.error === "string" ? data.error : "Speichern fehlgeschlagen.");
        return;
      }
      if (data?.id !== organisation.id) throw new Error();
      resetOrganisation();
      if (organisationEditor.current) {
        organisationEditor.current.open = false;
        organisationEditor.current.querySelector("summary")?.focus();
      }
      startRefresh(() => router.refresh());
    } catch {
      setOrgError("Speicherung nicht bestätigt. Der Entwurf bleibt hier. Bitte gespeicherte Daten vor einem weiteren Versuch prüfen.");
    }
    finally {
      window.clearTimeout(timeout);
      orgInFlight.current = false;
      setOrgSaving(false);
    }
  }

  const editDirty = !!editContactForm && !!original &&
    (["firstName","lastName","email","phone","isPrimary","isActive"] as const)
      .some(key => editContactForm[key] !== original[key]);
  const createDirty = !!(contactForm.firstName || contactForm.lastName || contactForm.email || contactForm.phone || contactForm.isPrimary);
  const contactDirty = canManage && (editDirty || createDirty);
  useEffect(() => {
    if (!contactDirty && !unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [contactDirty, unsaved]);

  async function createContact() {
    if (!canManage || contactInFlight.current || uncertainCreate) return;
    contactInFlight.current = true;
    setContactSaving(true);
    setContactError(null);
    try {
      const res = await fetch(`/api/sponsoring/organisations/${organisation.id}/contacts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: contactForm.firstName,
          lastName: contactForm.lastName,
          email: contactForm.email || null,
          phone: contactForm.phone || null,
          isPrimary: contactForm.isPrimary,
        }),
      });
      const data = await res.json();
      if (res.status >= 500 || res.redirected) throw new Error();
      if (!res.ok) {
        setContactError(typeof data?.error === "string" ? data.error : "Kontakt konnte nicht erstellt werden.");
        return;
      }
      if (res.status !== 201 || typeof data?.id !== "string" || !data.id.trim()) throw new Error();
      setContactForm({ firstName: "", lastName: "", email: "", phone: "", isPrimary: false });
      router.refresh();
    } catch {
      setUncertainCreate(true);
      router.refresh();
    } finally {
      contactInFlight.current = false;
      setContactSaving(false);
    }
  }

  async function saveContactEdit() {
    if (!canManage || !editingContactId || !editContactForm || contactInFlight.current) return;
    contactInFlight.current = true;
    setContactSaving(true);
    setContactError(null);
    try {
      const res = await fetch(
        `/api/sponsoring/organisations/${organisation.id}/contacts/${editingContactId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName: editContactForm.firstName,
            lastName: editContactForm.lastName,
            email: editContactForm.email,
            phone: editContactForm.phone,
            isPrimary: editContactForm.isPrimary,
            isActive: editContactForm.isActive,
          }),
        },
      );
      const data = await res.json();
      if (res.status >= 500 || res.redirected) throw new Error();
      if (!res.ok) {
        setContactError(typeof data?.error === "string" ? data.error : "Kontakt konnte nicht gespeichert werden.");
        return;
      }
      if (data?.id !== editingContactId) throw new Error();
      setEditingContactId(null);
      setEditContactForm(null);
      router.refresh();
    } catch {
      setContactError("Speichern nicht bestätigt. Dein Entwurf bleibt erhalten. Bitte den Kontakt vor einem erneuten Versuch prüfen.");
    } finally {
      contactInFlight.current = false;
      setContactSaving(false);
    }
  }

  return (
    <div className="sce-premium-workspace space-y-4">
      <section id="sponsor-overview" aria-label="Organisation" className="sce-premium-surface scroll-mt-24 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:p-5">
        <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-5">
          <div id="sponsor-logo" tabIndex={-1} className="min-w-0 scroll-mt-24 rounded-xl bg-white/85 p-1">
            <SponsorLogoUpload organisationId={organisation.id} name={organisation.name} logoUrl={organisation.logoUrl} canManage={canManage} />
          </div>
          <div className="min-w-0 lg:border-l lg:border-[var(--border)] lg:pl-6">
          <dl aria-label="Gespeicherte Sponsorendaten" className="grid min-w-0 grid-cols-[minmax(5rem,2fr)_minmax(0,3fr)] gap-1.5 sm:gap-2 sm:grid-cols-[1fr_2fr_1fr_1fr]">
            {[
              ["Status", organisation.status === "ACTIVE" ? "Aktiv" : "Archiviert"],
              ["Kategorie", organisation.category?.name ?? "Keine Kategorie"],
              ["Kontakte", organisation.contacts.length],
              ["Verträge", contracts.length],
            ].map(([label, value]) => (
              <div key={label} className="sce-premium-metric min-w-0 rounded-xl px-2 py-1 sm:px-3 sm:py-2">
                <dt className="text-xs text-[var(--text-2)]">{label}</dt>
                <dd className="mt-1 text-base font-semibold tabular-nums text-[var(--foreground)] [overflow-wrap:anywhere]">{label === "Status" ? <AdminStatusPill tone={organisation.status === "ACTIVE" ? "success" : "muted"} label={String(value)} /> : value}</dd>
              </div>
            ))}
          </dl>
            <div className="mt-3 hidden border-t border-[var(--border)] pt-3 xl:block">
              <CompanyAndBillingFacts organisation={organisation} />
            </div>
            <details className="mt-2 border-t border-[var(--border)] xl:hidden">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">
                Firmenkontakt &amp; Rechnungsdaten
              </summary>
              <CompanyAndBillingFacts organisation={organisation} />
            </details>
          </div>
        </div>
        {organisation.labels?.length ? <div className="mt-3 min-w-0"><SponsorLabelPills labels={organisation.labels} colors={labelColors} /></div> : null}
        {organisation.notes?.trim() ? (
          <details open={organisation.notes.trim().length <= 180} className="mt-3 border-t border-[var(--border)]">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2">Notizen</summary>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-2)] [overflow-wrap:anywhere]">
              {organisation.notes}
            </p>
          </details>
        ) : null}
        {canManage ? (
          <details id="sponsor-masterdata" ref={organisationEditor} className="mt-3 scroll-mt-24 border-t border-[var(--border)]">
            <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-offset-2">
              Stammdaten bearbeiten
              {unsaved && <span className="ml-2 text-xs font-medium text-[var(--text-2)]" role="status">
                {orgSaving ? "Wird gespeichert …" : "Nicht gespeichert"}
              </span>}
            </summary>
            <OrganisationFields
              fields={orgForm}
              categories={categories}
              canManage={canManage && !orgSaving}
              onChange={fields => setOrgForm(prev => ({ ...prev, ...fields }))}
            />
            <div className="mt-3 min-w-0">
              <SponsorCompanyFields values={orgForm} onChange={values => setOrgForm(prev => ({ ...prev, ...values }))} disabled={orgSaving} />
            </div>
            <div className="mt-3 min-w-0">
              <SponsorBillingFields values={orgForm} onChange={values => setOrgForm(prev => ({ ...prev, ...values }))} disabled={orgSaving} />
            </div>
            <div className="mt-3 min-w-0">
              <SponsorLabelsField labels={labelDraft} options={labelOptions} colors={colorDraft} onColorChange={changeLabelColor} disabled={orgSaving} onChange={changeLabels} />
            </div>
            {orgError ? <p role="alert" className="mt-3 text-sm text-[var(--sce-danger)]">{orgError}</p> : null}
            {changed && orgDirty && <p role="alert" className="mt-3 text-sm text-[var(--text-2)]">
              Die Stammdaten haben sich geändert. Bitte eigene Änderungen kopieren und den aktuellen Stand übernehmen.
            </p>}
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {orgDirty && !orgSaving && (confirmReset ? <>
                <Button className="min-h-11" type="button" variant="secondary" onClick={()=>setConfirmReset(false)}>Weiter bearbeiten</Button>
                <Button className="min-h-11" type="button" variant="danger" onClick={()=>{
                  resetOrganisation();
                  organisationEditor.current?.querySelector("summary")?.focus();
                }}>Entwurf verwerfen</Button>
              </> : <Button className="min-h-11" type="button" variant="secondary" onClick={()=>setConfirmReset(true)}>
                {changed ? "Aktuellen Stand laden" : "Zurücksetzen"}
              </Button>)}
              <Button type="button" className="min-h-11" onClick={saveOrganisation} disabled={orgSaving || changed || !orgDirty || confirmReset}>
                {orgSaving ? "Speichern…" : "Speichern"}
              </Button>
            </div>
          </details>
        ) : null}
      </section>
      <div id="sponsor-contacts" className="grid min-w-0 scroll-mt-24 items-start gap-4 lg:grid-cols-2" data-testid="sponsor-records">
        <SectionCard title="Kontakte">
          {contactDirty && <p role="status" className="mb-3 text-sm text-[var(--text-2)]">
            {editDirty ? "Ungespeicherte Änderungen. Bitte vor dem Kontaktwechsel speichern oder verwerfen." : "Neuer Kontakt noch nicht gespeichert."}
          </p>}
          {organisation.contacts.length === 0 ? (
            <p className="text-sm text-[var(--text-2)]">Noch keine Kontakte erfasst.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {organisation.contacts.map((contact) => (
                <li key={contact.id} className="sce-premium-contact flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[var(--foreground)]">
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <span className="sce-premium-avatar-frame inline-flex shrink-0 rounded-full p-0.5">
                          <PersonAvatar name={`${contact.firstName} ${contact.lastName}`} size={28} />
                        </span>
                        <span className="min-w-0">{contact.firstName} {contact.lastName}</span>
                      </span>
                      {contact.isPrimary ? (
                        <span>
                          <AdminStatusPill tone="default" label="Hauptkontakt" />
                        </span>
                      ) : null}
                      {!contact.isActive ? (
                        <span>
                          <AdminStatusPill tone="muted" label="Inaktiv" />
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--text-2)]">
                      {[contact.email, contact.phone].filter(Boolean).join(" · ") || "Keine Kontaktdaten"}
                    </p>
                  </div>
                  {canManage ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm" className="min-h-11"
                      aria-label={`Bearbeiten: Kontakt ${contact.firstName} ${contact.lastName}`}
                      disabled={contactSaving || editDirty}
                      onClick={(event) => {
                        if (contactInFlight.current || editDirty) return;
                        setOriginal(contact);
                        setContactError(null);
                        contactTrigger.current = event.currentTarget;
                        setEditingContactId(contact.id);
                        setEditContactForm({ ...contact });
                      }}
                    >
                      Bearbeiten
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          {canManage && editingContactId && editContactForm ? (
            <div ref={contactEditor} role="group" aria-label="Kontakt bearbeiten" className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">Kontakt bearbeiten</h3>
              <fieldset disabled={contactSaving} className="min-w-0">
                <ContactFields value={editContactForm} onChange={setEditContactForm} />
              </fieldset>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" className="min-h-11" onClick={saveContactEdit} disabled={contactSaving}>
                  Speichern
                </Button>
                <Button
                  type="button"
                  size="sm" className="min-h-11 h-auto max-w-full whitespace-normal py-2"
                  variant="secondary"
                  disabled={contactSaving}
                  onClick={() => {
                    if (contactInFlight.current) return;
                    setContactError(null);
                    setEditingContactId(null);
                    setEditContactForm(null);
                  }}
                >
                  {editDirty ? "Änderungen verwerfen" : "Abbrechen"}
                </Button>
              </div>
            </div>
          ) : null}

          {canManage ? (
            <details ref={addContact} className="mt-4 border-t border-[var(--border)]">
              <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-offset-2">Neuer Kontakt{createDirty ? " · Entwurf" : ""}</summary>
              <fieldset id="neuer-kontakt" tabIndex={-1} className="min-w-0 scroll-mt-24" disabled={contactSaving}>
                <ContactFields
                  value={{
                    ...contactForm,
                    isActive: true,
                    id: "",
                  }}
                  onChange={(next) =>
                    setContactForm({
                      firstName: next.firstName,
                      lastName: next.lastName,
                      email: next.email ?? "",
                      phone: next.phone ?? "",
                      isPrimary: next.isPrimary,
                    })
                  }
                  showPrimaryToggle
                />
                {uncertainCreate && <div className="mt-3 space-y-2">
                  <p role="alert" className="text-sm">Erstellung nicht bestätigt. Bitte zuerst die Kontaktliste prüfen, damit kein Duplikat entsteht.</p>
                  <Button type="button" variant="secondary" className="min-h-11" onClick={()=>setUncertainCreate(false)}>Liste geprüft</Button>
                </div>}
                <Button type="button" className="mt-3 min-h-11 h-auto max-w-full whitespace-normal py-2" onClick={createContact} disabled={contactSaving || uncertainCreate}>
                  {contactSaving ? "Erstellen…" : "Kontakt hinzufügen"}
                </Button>
                {(createDirty || uncertainCreate) && <Button type="button" variant="secondary" className="mt-3 min-h-11" onClick={()=>{
                  setContactForm({firstName:"",lastName:"",email:"",phone:"",isPrimary:false});
                  setUncertainCreate(false);
                  setContactError(null);
                  addContact.current?.querySelector("input")?.focus();
                }}>Entwurf verwerfen</Button>}
              </fieldset>
            </details>
          ) : null}
          {contactError ? <p role="alert" className="mt-2 text-sm text-[var(--sce-danger)]">{contactError}</p> : null}
        </SectionCard>
        <div id="sponsor-contracts" className="min-w-0 scroll-mt-24">
        <SponsorContractsSection
          locale={locale}
          sponsorOrganisationId={organisation.id}
          contracts={contracts}
          canManage={canManage}
        />
        </div>
      </div>

    </div>
  );
}

function CompanyAndBillingFacts({ organisation }: { organisation: OrganisationDetail }) {
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section aria-label="Firmenkontakt" className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]"><span className="sce-premium-icon-tile" aria-hidden="true"><Building2 size={16} /></span>Firmenkontakt</h2>
            <dl className="mt-2 grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs text-[var(--text-2)]">Firmenadresse</dt>
                <dd className="mt-0.5 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{[organisation.companyStreet, [organisation.companyPostalCode, organisation.companyCity].filter(Boolean).join(" "), organisation.companyCountry].filter(Boolean).join("\n") || "Nicht erfasst"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[var(--text-2)]">Firmentelefon</dt>
                <dd className="mt-0.5 text-sm [overflow-wrap:anywhere]">{organisation.companyPhone || "Nicht erfasst"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[var(--text-2)]">Firmen-E-Mail</dt>
                <dd className="mt-0.5 text-sm [overflow-wrap:anywhere]">{organisation.companyEmail ? <a className="font-medium text-[var(--sce-primary)] underline" href={"mailto:" + encodeURIComponent(organisation.companyEmail)}>{organisation.companyEmail}</a> : "Nicht erfasst"}</dd>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs text-[var(--text-2)]">Website</dt>
                <dd className="mt-0.5 text-sm [overflow-wrap:anywhere]">{organisation.websiteUrl && /^https?:\/\//i.test(organisation.websiteUrl) ? <a className="font-medium text-[var(--sce-primary)] underline" href={organisation.websiteUrl} target="_blank" rel="noopener noreferrer">{organisation.websiteUrl}</a> : "Nicht erfasst"}</dd>
              </div>
            </dl>
          </section>
          <section aria-label="Rechnungsdaten" className="min-w-0 border-t border-[var(--border)] pt-3 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]"><span className="sce-premium-icon-tile" aria-hidden="true"><ReceiptText size={16} /></span>Rechnungsdaten</h2>
            <dl className="mt-2 grid min-w-0 gap-2">
              <div className="min-w-0">
                <dt className="text-xs text-[var(--text-2)]">Rechnungsadresse</dt>
                <dd className="mt-0.5 text-sm whitespace-pre-line [overflow-wrap:anywhere]">{formatSponsorBillingAddress(organisation.invoiceBillingAddress?.street ? organisation.invoiceBillingAddress : null) || organisation.invoiceAddress || "Nicht erfasst"}{organisation.invoiceAddressSameAsCompany && <span className="block text-xs text-[var(--text-2)]">Identisch mit Firmenadresse</span>}{!organisation.invoiceBillingAddress?.street && organisation.invoiceAddress && <span className="block text-xs text-[var(--text-2)]">Nur Freitext · strukturierte Adresse für Finanzen ergänzen</span>}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[var(--text-2)]">Rechnungs-E-Mail-Adresse</dt>
                <dd className="mt-0.5 text-sm [overflow-wrap:anywhere]">{organisation.invoiceEmail ? <a className="font-medium text-[var(--sce-primary)] underline" href={"mailto:" + encodeURIComponent(organisation.invoiceEmail)}>{organisation.invoiceEmail}</a> : "Nicht erfasst"}</dd>
              </div>
            </dl>
          </section>

    </div>
  );
}

function ContactFields({
  value,
  onChange,
  showPrimaryToggle,
}: {
  value: ContactRow;
  onChange: (value: ContactRow) => void;
  showPrimaryToggle?: boolean;
}) {
  return (
    <div className="mt-3 grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Vorname
        <input
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.firstName}
          onChange={(e) => onChange({ ...value, firstName: e.target.value })}
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Nachname
        <input
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.lastName}
          onChange={(e) => onChange({ ...value, lastName: e.target.value })}
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        E-Mail
        <input
          inputMode="email"
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.email ?? ""}
          onChange={(e) => onChange({ ...value, email: e.target.value || null })}
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Telefon
        <input
          inputMode="tel"
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.phone ?? ""}
          onChange={(e) => onChange({ ...value, phone: e.target.value || null })}
        />
      </label>
      {showPrimaryToggle ? (
        <label
          className="flex items-center gap-2 text-sm text-[var(--foreground)] col-span-full"
          htmlFor={`sponsor-contact-primary-${value.id}`}
        >
          <SwitchThumb
            id={`sponsor-contact-primary-${value.id}`}
            checked={value.isPrimary}
            onChange={(checked) => onChange({ ...value, isPrimary: checked })}
            aria-label="Als Hauptkontakt markieren"
          />
          Als Hauptkontakt markieren
        </label>
      ) : (
        <>
          <label
            className="flex items-center gap-2 text-sm text-[var(--foreground)]"
            htmlFor={`sponsor-contact-primary-${value.id}`}
          >
            <SwitchThumb
              id={`sponsor-contact-primary-${value.id}`}
              checked={value.isPrimary}
              onChange={(checked) => onChange({ ...value, isPrimary: checked })}
              aria-label="Hauptkontakt"
            />
            Hauptkontakt
          </label>
          <label
            className="flex items-center gap-2 text-sm text-[var(--foreground)]"
            htmlFor={`sponsor-contact-active-${value.id}`}
          >
            <SwitchThumb
              id={`sponsor-contact-active-${value.id}`}
              checked={value.isActive}
              onChange={(checked) => onChange({ ...value, isActive: checked })}
              aria-label="Aktiv"
            />
            Aktiv
          </label>
        </>
      )}
    </div>
  );
}

function OrganisationFields({
  fields,
  categories,
  canManage,
  onChange,
}: {
  fields: {
    name: string;
    categoryId: string;
    notes: string;
  };
  categories: CategoryOption[];
  canManage: boolean;
  onChange: (next: typeof fields) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)] sm:col-span-2">
        Name
        <input
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          name="sponsor-name"
          maxLength={160}
          value={fields.name}
          disabled={!canManage}
          onChange={(e) => onChange({ ...fields, name: e.target.value })}
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Kategorie
        <select
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={fields.categoryId}
          disabled={!canManage}
          onChange={(e) => onChange({ ...fields, categoryId: e.target.value })}
        >
          <option value="">Keine Kategorie</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)] sm:col-span-2">
        Notizen
        <textarea
          className="mt-1 min-h-[88px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={fields.notes}
          disabled={!canManage}
          onChange={(e) => onChange({ ...fields, notes: e.target.value })}
        />
      </label>
    </div>
  );
}
