"use client";
import type { Edits } from "./FeeGrid";
import dynamic from "next/dynamic";
import {FeeDesk} from "./FeeDesk";
import { useFeeWorkflow } from "./FeeWorkflow";
import {lazy,Suspense} from "react";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useFinanceRange } from "@/components/admin/finance/useFinanceRange";
import { ageingBand, ageingBands } from "./ageing";
import type { Product } from "@/lib/finance/invoicing/pricing";
import type { RunSummary } from "@/lib/finance/invoicing/runs";
import { InvoiceListSelection, canOperate } from "./InvoiceListSelection";
import { GroupPicker, Paged } from "./GroupPicker";
import {
  displayIban,
  fallback,
  type Appearance,
} from "@/lib/finance/invoicing/theme";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  Download,
  FileText,
  Plus,
  Search,
  Settings2,
  Users,
} from "lucide-react";
import {
  quote,
  catalog,
  extrasSchema,
  type Tariff,
  type Extra,
} from "@/lib/finance/invoicing/pricing";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import {
  dateLabel,
  debtorSchema,
  invoiceTarget,
  eligible,
  includedTax,
  issuerSchema,
  labels,
  money,
  termsSchema,
  type Contact,
  type Debtor,
  type Issuer,
  type Operation,
  type Row,
  type Terms,
} from "@/lib/finance/invoicing/model";
import { runInvoiceCommand } from "./actions";
import { unpackInvoiceContacts, type PackedInvoiceContacts } from "@/lib/finance/invoicing/contact-transport";
import styles from "./invoices.module.css";

// Keep the initial fee desk interactive without downloading the separate
// invoice list/reconciliation, editor, or bank/PDF presentation modules.
// SSR remains enabled when a view is actually rendered.
const sectionLoading = () => <p role="status" className={styles.note}>Ansicht wird geladen …</p>;
const FeeGrid = dynamic(() => import("./FeeGrid").then(m=>m.FeeGrid), { loading: sectionLoading });
const Receivables = dynamic(() => import("./Receivables").then(m=>m.Receivables), { loading: sectionLoading });
const ProductCatalogue = dynamic(() => import("./ProductCatalogue").then(m=>m.ProductCatalogue), { loading: sectionLoading });
const RunStatus = dynamic(() => import("./RunStatus").then(m=>m.RunStatus), { loading: sectionLoading });
const BankSetup = dynamic(() => import("./BankSetup").then(m=>m.BankSetup), { loading: sectionLoading });
const InvoiceHeader = dynamic(() => import("./BankSetup").then(m=>m.InvoiceHeader), { loading: sectionLoading });
const Tariffs = dynamic(() => import("./TariffEditor").then(m=>m.Tariffs), { loading: sectionLoading });
const Extras = dynamic(() => import("./TariffEditor").then(m=>m.Extras), { loading: sectionLoading });
const FamilyFees=lazy(()=>import("./FamilyFees").then(m=>({default:m.FamilyFees})));
type Props = {
  memberSeason?: string;
  canReviewFamily?: boolean;
  unified?: boolean;
  createInvoice?: boolean;
  recipient?:Contact;
  runs?: RunSummary[];
  tenantId: string;
  name: string;
  tariffs?: Tariff[];
  products?: Product[];
  appearance?: Appearance;
  initial: Issuer | null;
  people: Contact[] | PackedInvoiceContacts;
  rows: Row[];
  day: string;
};
const blank = {
  name: "",
  street: "",
  houseNumber: "",
  postalCode: "",
  city: "",
  countryCode: "CH",
};
const fields = {
  name: "Name / Organisation",
  street: "Strasse",
  houseNumber: "Nr. (optional)",
  postalCode: "PLZ",
  city: "Ort",
  countryCode: "Land (ISO)",
};
function Address({
  value,
  change,
  errors,
}: {
  errors: Set<string>;
  value: typeof blank;
  change: (patch: Partial<typeof blank>) => void;
}) {
  return (
    <div className={styles.grid}>
      {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
        <label key={key}>
          {fields[key]}
          <input
            aria-invalid={errors.has(key)}
            value={value[key]}
            onChange={(e) =>
              change({
                [key]:
                  key === "countryCode"
                    ? e.target.value.toUpperCase()
                    : e.target.value,
              })
            }
          />
          {errors.has(key) && (
            <small className={styles.addressHint}>
              {key === "countryCode" ? "Zwei Buchstaben, z. B. CH" : !value[key].trim() ? "Bitte ausfüllen" : "Länge und Sonderzeichen prüfen"}
            </small>
          )}
        </label>
      ))}
    </div>
  );
}
function state(row: Row, day: string) {
  if (row.status === "VOID") return "Storniert";
  if (row.status === "PAID") return "Bezahlt";
  if (row.dispatch) return "Versand prüfen";
  if (row.dueOn < day) return "Überfällig";
  return row.sent ? "Versendet" : "Erstellt";
}
const manual: Contact = { ...blank, key: "manual", email: "" };
export function InvoiceWorkspace({
  memberSeason,
  canReviewFamily = false,
  unified,
  createInvoice,
  recipient,
  tenantId,
  name,
  initial,
  appearance = fallback,
  runs = [],
  tariffs = [],
  products: initialProducts = [],
  people: contactProjection,
  rows,
  day,
}: Props) {
  const people = useMemo(() => unpackInvoiceContacts(contactProjection), [contactProjection]);
  const router = useRouter();
  const { enterFamily } = useFeeWorkflow();
  const fees=useMemo(()=>{
    if(!memberSeason) return null;
    const batch=("Mitgliederbeitrag "+memberSeason).toLowerCase().replace(/\s+/g," ");
    const list=rows.filter(r=>r.batch===batch&&r.status!=="VOID");
    const total=list.reduce((s,r)=>s+r.amountMinor,0);
    const paid=list.reduce((s,r)=>s+(r.status==="PAID"?r.amountMinor:0),0);
    const late=list.reduce((s,r)=>s+(r.status==="OPEN"&&r.dueOn<day?r.amountMinor:0),0);
    return {list,total,paid,late};
  },[rows,memberSeason,day]);
  const [customMode,custom]=useState(false);
  const [seed,seedFamily]=useState<Contact[]>([]);
  const [familyMode,setFamilyMode]=useState(false);
  const [quick,setQuick]=useState(false);
  const [edits,updateEdits]=useState<Edits>(new Map());
  const [editRates,showRates]=useState(false);
  const [showDetails,expandDetails]=useState(false);
  const [showExtras,expandExtras]=useState(false);
  const [screen, go] = useState<"list" | "profile" | "new" | "review">(
    initial ? (recipient || createInvoice ? "new" : "list") : "profile",
  );
  const [account, setAccount] = useState(initial);
  const [issuer, setIssuer] = useState<Issuer>(
    initial ?? { ...blank, name, iban: "", vatId: "" },
  );
  const [terms, setTerms] = useState<Terms>({
    batch: memberSeason ? "Mitgliederbeitrag "+memberSeason : "",
    title: memberSeason !== undefined ? "Mitgliederbeitrag" : "",
    service: memberSeason ?? "",
    amountMinor: 0,
    rate: "none",
    dueOn: new Date(Date.parse(day) + 30 * 86400000).toISOString().slice(0, 10),
  });
  const [batchMode, setBatchMode] = useState(memberSeason !== undefined);
  const [selected, setSelected] = useState<Contact[]>(recipient?[recipient]:[]);
  const [category, setCategory] = useState(recipient?.key.split(":")[0] ?? "member");
  const [query, search] = useState("");
  const [filter, setFilter] = useState("");
  const [picked, pick] = useState<string[]>([]);
  const executing = useRef(false);
  const [busy, progress] = useState("");
  const [message, notice] = useState("");
  const [error, fail] = useState("");
  const [limit, setLimit] = useState(25);
  const [edit, setEdit] = useState("");
  const avatars = useMemo(() => new Map(people.map(p => [p.key, p.imageUrl])), [people]);
  const term = query.trim().toLowerCase().replace(/\s+/g, " ");
  const compactReference = term.replace(/\s/g, "");
  const matches = (...values: string[]) =>
    !term || values.join(" ").toLowerCase().includes(term);
  const categoryPeople = useMemo(
    () => people.filter((p) => p.key.startsWith(category + ":")),
    [people, category],
  );
  const candidates = [manual];
  const issueDates = useMemo(() => rows.map((r) => r.issuedOn), [rows]);
  const windowed = useFinanceRange(issueDates,"de-CH","Rechnungsdatum",()=>{pick([]);setLimit(25)},true);
  const issued = screen === "list" ? rows.filter(r=>windowed.contains(r.issuedOn)) : [];
  const visible = issued.filter(
    (r) =>
      (!filter || ageingBand(r,day) === filter ||
        (filter === "Offen"
          ? r.status === "OPEN"
          : filter === "Überfällig"
            ? r.status === "OPEN" && r.dueOn < day
            : filter === "Zu erinnern"
              ? eligible(r, "remind", day)
              : state(r, day) === filter)) &&
      (matches(r.batch, r.title, r.number, r.name, r.reference, r.email) ||
        r.reference.replace(/\s/g, "").toLowerCase().includes(compactReference)),
  );
  const selectedIds = new Set(picked);
  const chosen = visible.filter(r => selectedIds.has(r.id));
  const [saved, setSaved] = useState(tariffs);
  const [products, setProducts] = useState(initialProducts);
  const [lineVersion, resetLines] = useState(0);
  const [customTitle, setCustomTitle] = useState(false);
  function membership() {
    setAutomatic(true);
    if (!customTitle) setTerms({ ...terms, title: "Mitgliederbeitrag" });
  }
  const [rules, setRules] = useState(tariffs);
  const [automatic, setAutomatic] = useState(memberSeason !== undefined && tariffs.length > 0);
  const [positions, setPositions] = useState<Extra[]>([
    { name: memberSeason !== undefined ? "Mitgliederbeitrag" : "", amountMinor: 0, quantity: 1 },
  ]);
  const [supplements, setSupplements] = useState<Extra[]>([]);
  const extras = automatic ? supplements : positions;
  const setExtras = automatic ? setSupplements : setPositions;
  const grid=!!memberSeason&&!customMode&&!familyMode&&!editRates&&(!saved.length||quick)&&JSON.stringify(saved)===JSON.stringify(rules);
  const dirty = JSON.stringify(saved) !== JSON.stringify(rules);
  const normalized = useMemo(() => extrasSchema.safeParse(extras), [extras]);
  const pricing = useMemo(() => ({
    automatic,
    itemized: !automatic,
    extras: normalized.success ? normalized.data : extras,
  }), [automatic, normalized, extras]);
  const quotes = useMemo(() => {
    // Itemized positions apply identically to everyone. Only tariffs depend on the member.
    if (!pricing.automatic && selected.length) {
      const common = quote(selected[0], terms, pricing, saved, false);
      return selected.map(() => common);
    }
    return selected.map((p) => quote(p, terms, pricing, saved, !!p.family));
  }, [selected, terms, pricing, saved]);
  const breakdown = new Map<string, { count: number; amount: number }>();
  if (automatic)
    for (const q of quotes) {
      if (q.error) continue;
      const key = q.lines[0].name;
      const entry = breakdown.get(key) ?? { count: 0, amount: 0 };
      breakdown.set(key, {
        count: entry.count + 1,
        amount: entry.amount + q.amountMinor,
      });
    }
  const tariffSummary = automatic && selected.length > 0 && (
    <div className={styles.groupBar}>
      <h2>{terms.title || "Mitgliederbeitrag"} · Tarifübersicht</h2>
      {dirty ? (
        <p>Für die Berechnung bitte Tarife speichern.</p>
      ) : (
        <>
          {[...breakdown.entries()].map(([name, entry]) => (
            <div className={styles.bar} key={name}>
              <span>
                {name} · {entry.count}
              </span>
              <strong>{money(entry.amount)}</strong>
            </div>
          ))}
          {quotes.some((q) => q.error) && (
            <p role="alert">
              {quotes.filter((q) => q.error).length} ohne eindeutigen Preis.
              Bitte vor der Erstellung prüfen.
            </p>
          )}
          <small>Inklusive bestätigter Rabatte und Zusatzpositionen.</small>
        </>
      )}
    </div>
  );
  const total = quotes.reduce((sum, q) => sum + q.amountMinor, 0);
  const runTerms = { ...terms, amountMinor: quotes[0]?.amountMinor ?? 0 };
  async function saveRates() {return persistRates(rules)}
  async function persistRates(values:Tariff[]) {
    const parsed = catalog.safeParse(values);
    fail("");
    notice("");
    if (!parsed.success) {
      window.scrollTo(0, 0);
      return fail(
        "Eindeutige Tarifnamen, Altersgrenzen und Beiträge prüfen. Rabatt muss kleiner als der Beitrag sein.",
      );
    }
    progress("Tarife speichern …");
    try {
      const res = await runInvoiceCommand(tenantId, {
        kind: "tariffs",
        rules: parsed.data,
        previous: saved,
      });
      if (res.error) fail(res.error);
      else if (res.tariffs) {
        setRules(res.tariffs);
        setSaved(res.tariffs);
        setQuick(false);updateEdits(new Map());
        if(memberSeason && res.tariffs.length){membership();showRates(false)}
        notice("Vereinstarife gespeichert.");
      } else fail("Speichern nicht bestätigt. Seite neu laden.");
    } catch {
      fail("Speichern nicht bestätigt. Seite neu laden.");
    } finally {
      progress("");
      if(memberSeason)document.getElementById("finance-work")?.scrollIntoView();else window.scrollTo(0,0);
    }
  }
  const invalid = useMemo(
    () => selected.filter((p) => !debtorSchema.safeParse(p).success),
    [selected],
  );
  const problems = useMemo(() => {
    const keys = new Set(invalid.map((p) => p.key));
    quotes.forEach((q, i) => {
      if (q.error) keys.add(selected[i].key);
    });
    return keys;
  }, [invalid, quotes, selected]);
  const batchKey = terms.batch.trim().toLowerCase().replace(/\s+/g, " ");
  const billed = useMemo(() => new Set(
    rows.filter((r) => r.batch.toLowerCase().replace(/\s+/g, " ") === batchKey)
      .map((r) => r.target),
  ), [rows, batchKey]);
  const existingCount = selected.filter((p) => billed.has(invoiceTarget(p))).length;
  const [reviewSearch, setReviewSearch] = useState("");
  const reviewTerm = reviewSearch.trim().toLowerCase();
  const reviewed = reviewTerm
    ? selected.filter((p) => [p.name, p.email, p.city].join(" ").toLowerCase().includes(reviewTerm))
    : selected;
  const [problemsOnly, focusProblems] = useState(false);
  const indices = useMemo(
    () => new Map(selected.map((p, i) => [p.key, i])),
    [selected],
  );
  function changeRecipients(contacts: Contact[]) {
    setSelected(contacts);
    setEdit("");
    fail("");
  }
  const inspect =
    problemsOnly && problems.size
      ? selected.filter((p) => problems.has(p.key))
      : selected;
  const reset = () => {
    notice("");
    fail("");
    setReviewSearch("");
    search("");
    pick([]);
    setLimit(25);
  };
  const toggle = (p: Contact) => {
    setSelected(
      selected.some((s) => s.key === p.key)
        ? selected.filter((s) => s.key !== p.key)
        : batchMode
          ? [...selected, p]
          : [p],
    );
  };
  function review() {
    window.scrollTo(0, 0);
    fail("");
    if (!account || !issuerSchema.safeParse(account).success) {
      go("profile");
      return;
    }
    if (appearance.unavailable)
      return fail(
        "Vereinslogo nicht verfügbar. Bitte Vereinsprofil prüfen und Seite neu laden.",
      );
    if (selected.length > 1000)
      return fail(
        "Maximal 1’000 Empfänger pro Lauf. Bitte Auswahl eingrenzen.",
      );
    if (!selected.length || invalid.length)
      return fail("Empfänger auswählen und markierte Adressen prüfen.");
    if (automatic && dirty) return fail("Bitte Tarife zuerst speichern.");
    if (!normalized.success || (!automatic && !extras.length))
      return fail(
        "Positionen prüfen: Name, Menge und Einzelpreis sind erforderlich.",
      );
    const problem = quotes.findIndex((q) => q.error);
    if (problem !== -1)
      return fail(selected[problem].name + " · " + quotes[problem].error);
    if (!termsSchema.safeParse(runTerms).success || terms.dueOn < day)
      return fail(
        "Lauf, Leistung, Zeitraum, positiven CHF-Betrag und Fälligkeit prüfen.",
      );
    if (terms.rate !== "none" && !issuer.vatId)
      return fail("Zuerst die MWST-Nummer in den Bankdaten hinterlegen.");
    setReviewSearch("");
    go("review");
    window.scrollTo(0, 0);
  }
  async function execute(operation?: Operation, one?:Row) {
    const targets=one?[one]:chosen;
    if(one&&(screen!=="list"||!visible.includes(one)||picked.length))return;
    if (executing.current || busy || (screen === "review" && reviewTerm)) return;
    if (screen === "list" && (!operation || (!one&&chosen.length !== picked.length) || !canOperate(targets, operation, day))) return;
    executing.current = true;
    window.scrollTo(0, 0);
    notice("");
    fail("");
    progress("Wird verarbeitet …");
    let count = 0;
    try {
      if (screen === "review") {
        const background = selected.length > 10;
        const res = await runInvoiceCommand(tenantId, {
          kind: background ? "queue" : "issue",
          issuer,
          terms: runTerms,
          pricing: {
            ...pricing,
            ...(memberSeason&&!customMode?{desk:true}:{}),
            review: selected.map((p, i) => ({
              key: p.key,
              family: automatic && !!p.family,
              lines: quotes[i].lines,
            })),
          },
          debtors: selected.map((p) => debtorSchema.parse(p)),
        });
        if (res.error) return fail(res.error);
        count = res.count ?? 0;
        notice(
          background
            ? terms.batch +
                " · " +
                selected.length +
                " Rechnungen vorgemerkt. Sie können die Seite schliessen."
            : count +
                " neu erstellt · " +
                (selected.length - count) +
                " bereits vorhanden. Kein E-Mail-Versand.",
        );
        setSelected([]);
        setPositions([{ name: "", amountMinor: 0, quantity: 1 }]);
        setSupplements([]);
        setTerms({ ...terms, batch: "", title: "", service: "", rate: "none" });
        setAutomatic(false);
        setCustomTitle(false);
        setBatchMode(false);
        setCategory("member");
        setEdit("");
        setLimit(25);
        search(terms.batch.trim().replace(/\s+/g, " "));
        setFilter("");
      } else if (operation) {
        for (const row of targets) {
          progress(count + " / " + targets.length + " verarbeitet");
          const res = await runInvoiceCommand(tenantId, {
            kind: "operate",
            action: operation,
            id: row.id,
          });
          if (res.error)
            return fail(
              count + " abgeschlossen. " + row.number + " · " + res.error,
            );
          count++;
        }
        notice(count + " abgeschlossen · " + labels[operation]);
      }
      go("list");
      window.scrollTo(0, 0);
    } catch {
      fail("Verbindung unterbrochen. Bitte Verlauf prüfen.");
    } finally {
      executing.current = false;
      progress("");
      pick([]);
      router.refresh();
    }
  }
  const updating = selected.find((s) => s.key === edit);
  const addressEditor = useRef<HTMLDivElement>(null);
  const validation = updating && debtorSchema.safeParse(updating);
  const errors = new Set<string>(
    validation && !validation.success
      ? validation.error.issues.map((issue) => String(issue.path[0]))
      : [],
  );
  const nextInvalid = invalid.find((person) => person.key !== edit);
  function focusAddress() {
    const panel = addressEditor.current;
    const target = panel?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
      ?? panel?.querySelector<HTMLInputElement>("input:not([type=checkbox])");
    target?.focus();
  }
  useEffect(() => {
    if (edit) focusAddress();
  }, [edit]);
  function checkAddress(key: string) {
    if (edit === key) focusAddress();
    else setEdit(key);
  }
  const updateContact = (patch: Partial<Debtor>) =>
    setSelected(selected.map((p) => (p.key === edit ? { ...p, ...patch } : p)));
  return (
    <section className={styles.root} aria-busy={!!busy}>
      {(!memberSeason || screen!=="new") && <header className={styles.bar}>
        <div>
          <small>{name} · CHF</small>
          {(!unified || (screen!=="list" && screen!=="new")) && <h2 className="sce-type-section-title">
            {screen === "profile"
              ? "Bankdaten & Design"
              : screen === "list"
                ? "Rechnungen"
                : screen === "new"
                  ? "Neue Rechnung"
                  : "Lauf prüfen"}
          </h2>}
        </div>
        {screen === "list" ? (
          <div className={styles.actions}>
            <button
              disabled={!!busy}
              onClick={() => {
                reset();
                go("profile");
              }}
            >
              <Settings2 size={16} />
              Bankdaten
            </button>
            {!unified && <button
              className={styles.primary}
              disabled={!!busy}
              onClick={() => {
                reset();
                go("new");
              }}
            >
              <Plus size={16} />
              Rechnung erstellen
            </button>}
          </div>
        ) : (
          <button
            disabled={!!busy}
            onClick={() => {
              reset();

              go(screen === "review" ? "new" : "list");
            }}
          >
            <ChevronLeft size={16} />
            {unified && screen==="new" ? "Rechnungsliste" : "Zurück"}
          </button>
        )}
      </header>}
      {message && (
        <p role="status" className={styles.note}>
          {message}
        </p>
      )}
      {busy && (
        <p role="status" className={styles.note}>
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <fieldset disabled={!!busy}>
        {screen === "profile" && (
          <BankSetup
            tenantId={tenantId}
            name={name}
            initial={account}
            appearance={appearance}
            onSaved={(v) => {
              setAccount(v);
              setIssuer(v);
              notice("Bankdaten und Design gespeichert.");
              go("list");
            }}
          />
        )}
        {customMode && fees && screen==="new" && fees.total>0 && <details className={styles.card}>
          <summary className="cursor-pointer">Mitgliederbeiträge · {memberSeason} · {fees.list.length} Rechnungen</summary>
          <progress className="w-full" aria-label="Betrag vollständig bezahlter Rechnungen" value={fees.paid} max={fees.total}/>
          <div className={styles.bar}><strong>Bezahlt {money(fees.paid)}</strong><span>Offen {money(fees.total-fees.paid)}</span><span>Davon überfällig {money(fees.late)}</span></div>
          <p>Standardlauf · Rechnungsstatus ohne Teilzahlungen</p>
          <button disabled={!!edits.size} onClick={()=>{setFamilyMode(false);go("list")}}>Rechnungsliste und Zahlungseingänge</button>
        </details>}
        {memberSeason && screen==="new" && <div className={styles.feeTop}>
          <div className={styles.actions}>
            {(customMode||familyMode||editRates)&&<button onClick={()=>{custom(false);setFamilyMode(false);showRates(false);fail("")}}>‹ Beitragsübersicht</button>}
            {!grid&&<button onClick={()=>{if(familyMode||customMode||dirty||editRates)showRates(!editRates);else setQuick(true)}}><Settings2 size={16}/> {editRates?"Regeln schliessen":"Beiträge bearbeiten"}</button>}
            <button onClick={()=>{setFamilyMode(false);go("list")}}>Rechnungsliste</button>
          </div>
        </div>}
        {memberSeason&&screen==="new"&&grid&&<FeeGrid people={people} saved={saved} season={memberSeason} edits={edits} update={updateEdits}
          advanced={()=>showRates(true)} close={()=>setQuick(false)}
          save={persistRates}/>}
        {memberSeason && screen==="new"&&!grid&&!familyMode&&!customMode&&!editRates&&<FeeDesk
          people={people} rows={rows} rules={saved} season={memberSeason} day={day} due={terms.dueOn} dirty={dirty||!!edits.size}
          setup={t=>{if(t&&rules.length<40&&!rules.some(r=>r.name===t.name))setRules([...rules,t]);showRates(true)}}
          list={()=>{search("");go("list")}}
          manual={p=>{custom(true);setSelected(p?[p]:[]);setAutomatic(!!p);setBatchMode(true);setEdit(p?.key??"");setTerms({...terms,batch:"Mitgliederbeitrag "+memberSeason,service:memberSeason,title:"Mitgliederbeitrag"})}}
          family={canReviewFamily ? ps=>{enterFamily();seedFamily(ps);setFamilyMode(true);showRates(!saved.length)} : undefined}
          prepare={(ps,t)=>{
            fail("");
            if(!account||!issuerSchema.safeParse(account).success){go("profile");return}
            if(appearance.unavailable)return fail("Vereinslogo prüfen.");
            if(ps.length>1000)return fail("Maximal 1’000 Empfänger. Auswahl eingrenzen.");
            if(!termsSchema.safeParse({...t,amountMinor:1}).success||t.dueOn<day)return fail("Zeitraum und Fälligkeit prüfen.");
            setSelected(ps);setTerms(t);setSupplements([]);setAutomatic(true);setBatchMode(true);setReviewSearch("");setEdit("");go("review");
            document.getElementById("finance-work")?.scrollIntoView();
          }}/>}
        {memberSeason && screen==="new" && editRates && <Tariffs rules={rules} setRules={setRules} people={people} dirty={dirty} save={saveRates}/>}
        {memberSeason && screen==="new" && familyMode && !saved.length && !editRates &&
          <section className={styles.feeIntro}>
            <Users size={26} aria-hidden/>
            <div><h2>Familienbeiträge einrichten</h2><p>Hinterlege zuerst die Beiträge pro Mitgliedschaft. Danach kannst du Eltern und Kinder zusammen oder getrennt abrechnen.</p></div>
            <button className={styles.primary} onClick={()=>showRates(true)}>Tarife einrichten</button>
          </section>}
        {canReviewFamily && memberSeason && saved.length>0 && familyMode && screen==="new" && <Suspense fallback={<p>Familienbeiträge laden …</p>}><FamilyFees seed={seed} tenantId={tenantId} people={people} rules={saved} canSave={!dirty} onSaved={v=>{setSaved(v);setRules(v)}} season={memberSeason} due={terms.dueOn} done={()=>{setFamilyMode(false);go("list");router.refresh()}}/></Suspense>}
        {!familyMode && memberSeason !== undefined && screen === "review" && (
          <section aria-label="Mitgliederbeiträge" className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <strong>Vorschau prüfen</strong>
              <span aria-live="polite">{selected.length} ausgewählt · {money(total)}</span>
            </div>
            <p className="mt-2 text-sm">Empfänger, Beträge und QR-Referenzen vor der Freigabe prüfen.</p>



          </section>
        )}
        {!familyMode && (!memberSeason||customMode) && screen === "new" && (
          <>
            {memberSeason && <div className={styles.feeIntro}>
              <div><h2>{memberSeason}</h2><p>{automatic?"Mitgliedertarife":"Einheitlicher Beitrag"} · Fällig am {dateLabel(terms.dueOn)}</p></div>
              <strong aria-live="polite">{selected.length} ausgewählt · {money(total)}</strong>
              <button aria-expanded={showDetails} onClick={()=>expandDetails(!showDetails)}>Rechnungsdetails</button>
            </div>}
            {!memberSeason&&<nav className={styles.facts} aria-label="Rechnungsübersicht">
              <a href="#bill-recipients"><small>Empfänger</small><strong>{selected.length===1?selected[0].name:selected.length||"Auswählen"}</strong></a>
              <a href="#bill-details"><small>Fällig am</small><strong>{terms.dueOn?dateLabel(terms.dueOn):"—"}</strong></a>
              <a href="#bill-lines"><small>Gesamtbetrag</small><strong>{selected.length?money(total):"—"}</strong></a>
            </nav>}
            <div className={memberSeason?undefined:styles.compose}>
            <div id="bill-details" className={styles.card} hidden={!!memberSeason&&!showDetails}>
              <div className={styles.bar}>
                <h2>1 · Rechnungsdetails</h2>
                <div className={styles.actions}>
                  <button
                    aria-pressed={!batchMode}
                    disabled={selected.length > 1}
                    onClick={() => setBatchMode(false)}
                  >
                    <FileText size={16} />
                    Einzelrechnung
                  </button>
                  <button
                    aria-pressed={batchMode}
                    onClick={() => setBatchMode(true)}
                  >
                    <Users size={16} />
                    Sammellauf
                  </button>
                </div>
              </div>
              <p>
                {batchMode
                  ? "Jeder ausgewählte Kontakt erhält eine eigene Rechnung mit eigener QR-Referenz."
                  : "Eine Rechnung für ein Mitglied, einen Sponsor oder einen anderen Kontakt."}
              </p>
              <div className={styles.grid}>
                <label>
                  Rechnungslauf
                  <input
                    placeholder={memberSeason ? `Beiträge ${memberSeason}` : "z. B. Sommerfest"}
                    value={terms.batch}
                    onChange={(e) =>
                      setTerms({ ...terms, batch: e.target.value })
                    }
                  />
                </label>
                <label>
                  Rechnungstitel
                  <input
                    placeholder={memberSeason ? "Mitgliederbeitrag" : "z. B. Standmiete"}
                    value={terms.title}
                    onChange={(e) => {
                      setCustomTitle(Boolean(e.target.value.trim()));
                      setTerms({ ...terms, title: e.target.value });
                    }}
                  />
                </label>
                <label>
                  Leistungszeitraum
                  <input
                    placeholder={memberSeason || "Datum oder Zeitraum"}
                    value={terms.service}
                    onChange={(e) =>
                      setTerms({ ...terms, service: e.target.value })
                    }
                  />
                </label>

                <label>
                  MWST
                  <select
                    value={terms.rate}
                    onChange={(e) =>
                      setTerms({
                        ...terms,
                        rate: e.target.value as Terms["rate"],
                      })
                    }
                  >
                    <option value="none">Ohne MWST-Ausweis</option>
                    {["81", "26", "38"].map((n) => (
                      <option key={n} value={n}>
                        Inkl. {Number(n) / 10} %
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Fällig am
                  <input
                    type="date"
                    min={day}
                    value={terms.dueOn}
                    onChange={(e) =>
                      setTerms({ ...terms, dueOn: e.target.value })
                    }
                  />
                </label>
              </div>
            </div>
            <div className={styles.card}>
              <div className={styles.bar}>
                <h2 className="scroll-mt-28" id="bill-lines">{memberSeason?"Beitrag":"2 · Positionen"}</h2>
                {(!unified || memberSeason || automatic) && <div className={styles.actions}>
                  <button
                    aria-pressed={!automatic}
                    onClick={() => {
                      if (automatic && !customTitle)
                        setTerms({ ...terms, title: positions[0]?.name ?? "" });
                      setAutomatic(false);
                    }}
                  >
                    Eigene Positionen
                  </button>
                  <button aria-pressed={automatic} onClick={()=>{membership();if(memberSeason&&!saved.length)showRates(true)}}>
                    Mitgliedertarife
                  </button>
                </div>}
              </div>
              {memberSeason && automatic && <button aria-expanded={showExtras} onClick={()=>expandExtras(!showExtras)}>Zusatzpositionen ({extras.length})</button>}
              {(!memberSeason || showExtras || !automatic) && <ProductCatalogue
                tenantId={tenantId}
                products={products}
                change={setProducts}
                items={extras}
                automatic={automatic}
                tariffs={saved.length}
                membership={membership}
                insert={(next, title) => {
                  setExtras(next);
                  resetLines((v) => v + 1);
                  if (!automatic && !terms.title.trim())
                    setTerms({ ...terms, title });
                }}
              />}
              {automatic && !memberSeason && (
                <Tariffs
                  rules={rules}
                  setRules={setRules}
                  people={people}
                  dirty={dirty}
                  save={saveRates}
                />
              )}
              {(!memberSeason || !automatic || showExtras) && <Extras
                key={String(automatic) + lineVersion}
                items={extras}
                automatic={automatic}
                change={setExtras}
              />}
              <small>
                Pro Lauf und Empfänger wird nur eine Rechnung erstellt. Für eine
                neue Forderung einen neuen Lauf wählen.
              </small>
            </div>
            <div className={styles.card}>
              <h2 className="scroll-mt-28" id="bill-recipients">{memberSeason?"Mitglieder auswählen":"3 · Empfänger"}</h2>
              <div className={styles.actions} hidden={!!memberSeason}>
                {["Mitglieder", "Sponsoren", "Debitoren", "Andere"].map((title, i) => {
                  const key = ["member", "sponsor", "party", "manual"][i];
                  return (
                    <button
                      key={key}
                      aria-pressed={category === key}
                      onClick={() => {
                        setCategory(key);
                        search("");
                        setLimit(25);
                      }}
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
              {category !== "manual" ? (
                <GroupPicker
                  key={category}
                  members={category === "member"}
                  people={categoryPeople}
                  selected={selected}
                  billed={billed}
                  problems={problems}
                  single={!batchMode}
                  change={(contacts, single) => {
                    setBatchMode(!single);
                    changeRecipients(contacts);
                  }}
                />
              ) : (
                <>
                  <div className={styles.scroll}>
                    {candidates.slice(0, limit).map((p) => (
                      <label key={p.key} className={styles.person}>
                        <NativeSwitch
                          checked={selected.some((s) => s.key === p.key)}
                          onChange={() => {
                            toggle(p);
                            setEdit(p.key === "manual" && !indices.has(p.key) ? p.key : "");
                          }}
                        />
                        <PersonAvatar
                          name={p.name || "Kontakt"}
                          imageUrl={p.imageUrl}
                          size={32}
                        />
                        {p.name || "Manueller Kontakt"}
                      </label>
                    ))}
                    {!candidates.length && <p>Keine verfügbaren Kontakte.</p>}
                    {candidates.length > limit && (
                      <button onClick={() => setLimit(limit + 50)}>
                        Weitere anzeigen
                      </button>
                    )}
                  </div>
                </>
              )}
              <div className={styles.bar}>
                <h2>
                  {selected.length} ausgewählt · {money(total)}
                </h2>
                <button
                  onClick={() => {
                    setSelected([]);
                    setEdit("");
                  }}
                >
                  Auswahl löschen
                </button>
              </div>
              {automatic && selected.length > 0 && (
                <small>
                  Person auswählen, um die Rechnungsadresse oder den
                  Familienrabatt zu prüfen.
                </small>
              )}
              {invalid.length > 0 && (
                <div className={styles.bar}>
                  <p role="status">{invalid.length} unvollständig · Rechnungsadressen ergänzen</p>
                  <button type="button" onClick={() => checkAddress(invalid[0].key)}>
                    Adressen prüfen
                  </button>
                </div>
              )}
              {tariffSummary}
              {batchMode && selected.length > 0 && (
                <div className={styles.bar}>
                  <p>
                    {selected.filter((p) => !p.email).length} nur PDF ·{" "}
                    {existingCount} im Lauf
                    erfasst · {problems.size} zu prüfen
                  </p>
                  {problems.size > 0 && (
                    <button
                      aria-pressed={problemsOnly}
                      onClick={() => focusProblems(!problemsOnly)}
                    >
                      {problemsOnly ? "Ganze Auswahl" : "Nur Prüfbedarf"}
                    </button>
                  )}
                </div>
              )}
              <Paged
                label="Auswahl"
                key={String(problemsOnly)}
                people={inspect}
                render={(p) => {
                  const i = indices.get(p.key)!;
                  return (
                    <button
                      key={p.key}
                      className={styles.contact}
                      aria-expanded={edit === p.key}
                      onClick={() => checkAddress(p.key)}
                    >
                      <PersonAvatar
                        name={p.name || "Kontakt"}
                        imageUrl={p.imageUrl}
                        size={28}
                      />
                      {p.name || "Kontakt"} ·{" "}
                      {invalid.includes(p)
                        ? "Adresse prüfen"
                        : quotes[i].error ||
                          (automatic ? quotes[i].lines[0].name + " · " : "") +
                            money(quotes[i].amountMinor)}{" "}
                      {automatic && p.family ? " · Familienrabatt" : ""}
                    </button>
                  );
                }}
              />
              {updating && (
                <div ref={addressEditor} className={styles.note}>
                  <h2>Rechnungsadresse für diesen Lauf</h2>
                  <p>{updating.name || "Manueller Kontakt"} · Änderungen gelten nur für diesen Lauf.</p>
                  {canReviewFamily && automatic && updating.key.startsWith("member:") && (
                    <label className={styles.person}>
                      <NativeSwitch
                        checked={!!updating.family}
                        onChange={(e) =>
                          setSelected(
                            selected.map((p) =>
                              p.key === edit
                                ? { ...p, family: e.target.checked }
                                : p,
                            ),
                          )
                        }
                      />
                      Familienrabatt für {updating.name} bestätigt
                    </label>
                  )}
                  <Address errors={errors} value={updating} change={updateContact} />
                  <label>
                    E-Mail (leer für PDF) · {updating.name || "Kontakt"}
                    <input
                      type="email"
                      aria-invalid={errors.has("email")}
                      value={updating.email}
                      onChange={(e) => updateContact({ email: e.target.value })}
                    />
                    {errors.has("email") && (
                      <small className={styles.addressHint}>E-Mail korrigieren oder für PDF leer lassen</small>
                    )}
                  </label>
                  <div className={styles.actions}>
                    <button type="button" onClick={() => setEdit("")}>{errors.size ? "Schliessen" : "Fertig"}</button>
                    {nextInvalid && (
                      <button type="button" className={styles.primary} disabled={!!errors.size}
                        onClick={() => checkAddress(nextInvalid.key)}>
                        Nächste Adresse prüfen ({invalid.length - Number(!!errors.size)})
                      </button>
                    )}
                  </div>
                </div>
              )}
              <button className={styles.primary} onClick={review}>
                {batchMode ? "Lauf prüfen" : "Rechnung prüfen"}
              </button>
            </div>
            </div>
          </>
        )}
        {screen === "review" && (
          <div className={styles.card}>
            <div className={styles.bar}>
              <h2>{terms.batch} · {selected.length} {selected.length === 1 ? "Rechnung" : "Rechnungen"}</h2>
              <strong className={styles.reviewTotal}>{money(total)}</strong>
            </div>
            {tariffSummary}
            <InvoiceHeader name={name} appearance={appearance} draft={issuer} />
            {existingCount > 0 && (
              <p className={styles.note} role="status">
                Bereits in diesem Lauf erfasst · {existingCount} von {selected.length}.
                Das Total enthält auch diese Positionen. Abweichende Daten können die Erstellung stoppen.
              </p>
            )}
            <div className={styles.reviewFacts}>
              <p>Zahlungskonto · {displayIban(issuer.iban)}</p>
              <p>
                {terms.title} · {terms.service} · fällig am{" "}
                {dateLabel(terms.dueOn)}
              </p>
              <p>
                {terms.rate === "none"
                  ? "Ohne MWST-Ausweis"
                  : "Enthaltene MWST gesamt: " +
                    money(
                      quotes.reduce(
                        (sum, q) =>
                          sum +
                          includedTax({ ...terms, amountMinor: q.amountMinor }),
                        0,
                      ),
                    )}
              </p>
              {batchMode && <p>{selected.filter((p) => !p.email).length} nur PDF</p>}
            </div>
            {selected.length > 1 && (
              <div className={styles.reviewSearch}>
                <label>
                  Auswahl durchsuchen
                  <input type="search" value={reviewSearch} placeholder="Name, E-Mail oder Ort"
                    onChange={(e) => setReviewSearch(e.target.value)} />
                </label>
                {reviewTerm && (
                  <>
                    <span role="status">{reviewed.length} von {selected.length} · Die Auswahl bleibt unverändert.</span>
                    <button type="button" onClick={() => setReviewSearch("")}>Alle anzeigen</button>
                  </>
                )}
              </div>
            )}
            <Paged
              key={reviewTerm}
              label="Rechnungen"
              focusable
              people={reviewed}
              render={(p) => {
                const i = indices.get(p.key)!;
                return (
                  <div key={p.key} className={styles.review}>
                    <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32} />
                    <div>
                      <strong>{p.name}</strong>
                      {billed.has(invoiceTarget(p)) && <small>Im Lauf erfasst</small>}
                      <small>
                        {p.street} {p.houseNumber}, {p.postalCode} {p.city}{" "}
                        {p.countryCode}
                      </small>
                      <small>{p.email || "Nur PDF"}</small>
                    </div>
                    <div className={styles.reviewAmounts}>
                      {quotes[i].lines.map((item, n) => (
                        <small className={styles.charge} key={n}>
                          <span>
                            {item.name}
                            {item.quantity !== 1 && " · " + item.quantity + " × " + money(item.amountMinor)}
                          </span>
                          {quotes[i].lines.length > 1 && <span>{money(item.quantity * item.amountMinor)}</span>}
                        </small>
                      ))}
                      <strong className={styles.charge}>
                        <span>Total</span>
                        <span>{money(quotes[i].amountMinor)}</span>
                      </strong>
                    </div>
                  </div>
                );
              }}
            />
            <div className={styles.confirmReview}>
              <p>
                {selected.length === 1
                  ? "Die Rechnung wird verbindlich erstellt."
                  : "Die Rechnungen werden verbindlich erstellt."}{" "}
                Der Versand erfolgt separat.{" "}
                {selected.length > 10
                  ? "Nach der Bestätigung läuft die Erstellung im Hintergrund."
                  : "Diese Seite bis zum Abschluss offen lassen."}
              </p>
              {reviewTerm && <p>Vor der Bestätigung bitte alle Rechnungen anzeigen.</p>}
              <button className={styles.primary} disabled={!!reviewTerm} onClick={() => execute()}>
                <Check size={16} />
                {selected.length > 10 ? "Lauf starten" : "Jetzt erstellen"}
              </button>
            </div>
          </div>
        )}
        {screen === "list" && (
          <>
            {windowed.control}
            {windowed.active&&rows.some(r=>r.status==="OPEN"&&!windowed.contains(r.issuedOn))&&<p role="status">Weitere offene Rechnungen ausserhalb des Zeitraums. <button type="button" onClick={windowed.showAll}>Alle anzeigen</button></p>}
            <Receivables
              key={tenantId}
              rows={issued}
              day={day}
              tenantId={tenantId}
              filter={filter}
              select={(v) => {
                reset();
                setFilter(v);
              }}
            />
            <RunStatus
              key={runs.map((r) => r.id + ":" + r.version).join(",")}
              initial={runs}
              tenantId={tenantId}
              open={(batch) => {
                reset();
                setFilter("");
                search(batch.trim().toLowerCase().replace(/\s+/g, " "));
              }}
            />
            <div className={styles.card}>
              <div className={`${styles.bar} ${styles.invoiceFilters}`}>
                <label className={styles.person}>
                  <Search size={17} />
                  <input
                    type="search"
                    placeholder="Name, Lauf oder Referenz"
                    title="Name, Lauf oder Referenz"
                    aria-label="Rechnungen suchen"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      setLimit(25);
                      pick([]);
                    }}
                  />
                </label>
                <select
                  aria-label="Status"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setLimit(25);
                    pick([]);
                  }}
                >
                  <option value="">Alle Status</option>
                  {[
                    "Offen",
                    "Zu erinnern",
                    "Erstellt",
                    "Versendet",
                    "Überfällig",
                    ...ageingBands,
                    "Bezahlt",
                    "Storniert",
                    "Versand prüfen",
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className={styles.bar}>
                <small role="status">
                  {Math.min(limit, visible.length)} von {visible.length} angezeigt
                </small>
                {(query || filter) && (
                  <button onClick={() => { reset(); setFilter(""); }}>Suche und Status zurücksetzen</button>
                )}
              </div>
              {(visible.length > 0 || picked.length > 0) && (
                <InvoiceListSelection key={tenantId} rows={visible} limit={limit}
                  picked={picked} chosen={chosen} day={day} pick={pick} execute={execute} />
              )}
              {visible.slice(0, limit).map((r) => (
                <article key={r.id} className={styles.row}>
                  <NativeSwitch
                    aria-label={r.number + " auswählen"}
                    checked={selectedIds.has(r.id)}
                    disabled={r.status !== "OPEN" || !!r.dispatch}
                    onChange={() => {
                      pick(
                        selectedIds.has(r.id)
                          ? picked.filter((v) => v !== r.id)
                          : [...picked, r.id],
                      );
                    }}
                  />
                  <PersonAvatar
                    name={r.name}
                    imageUrl={avatars.get(r.target)}
                    size={36}
                  />
                  <div>
                    <b>{r.name}</b>
                    <small>
                      {r.number} · {r.title}
                    </small>
                    <small>{r.batch} · {r.email || "Nur PDF"}</small>
                  </div>
                  <div>
                    <strong>{money(r.amountMinor)}</strong>
                    <small>Fällig {dateLabel(r.dueOn)}</small>
                  </div>
                  <span data-sce-status-tone={sceStatusTone(state(r, day))} data-state={state(r, day)}>{state(r, day)}</span>
                  <div className={styles.actions}>
                  <a
                    href={"/dashboard/finance/invoices/" + r.id}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={"PDF " + r.number}
                  >
                    <Download size={16} /> PDF
                  </a>
                  {!picked.length&&(["paid","void"] as const).map(op=>eligible(r,op,day)&&<button type="button" key={op} onClick={()=>{
                    if(window.confirm([labels[op]+"?",r.number+" · "+r.name,money(r.amountMinor),op==="void"?"Die Rechnung bleibt als storniert erhalten. Dies kann nicht rückgängig gemacht werden.":"Nur bei vollständigem Zahlungseingang bestätigen."].join("\n")))void execute(op,r);
                  }}>{labels[op]}</button>)}
                  </div>
                  <details>
                    <summary>Verlauf und Referenz</summary>
                    <p>{r.reference}</p>
                    {r.events.map((ev, i) => (
                      <p key={i}>
                        {new Date(ev.date).toLocaleString("de-CH", {
                          timeZone: "Europe/Zurich",
                        })}{" "}
                        · {ev.kind} · {ev.detail}
                      </p>
                    ))}
                  </details>
                </article>
              ))}
              {visible.length > limit && (
                <button onClick={() => setLimit(limit + 50)}>
                  Weitere anzeigen
                </button>
              )}
              {!visible.length && (
                <div className={styles.empty}>
                  <FileText size={32} />
                  <h2>
                    {rows.length ? "Keine Treffer" : "Noch keine Rechnungen"}
                  </h2>
                  <p>
                    {rows.length
                      ? "Suche oder Status anpassen."
                      : "Einzelrechnung oder Mitgliederlauf erstellen und vor dem Versand prüfen."}
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </fieldset>
    </section>
  );
}
