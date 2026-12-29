import { PersonPreview } from "@/components/shared/PersonPreview";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { pendenzReference } from "@/lib/meetings/pendenz-reference";
import { ArrowLeft, ArrowDown, ArrowUp } from "lucide-react";
import ProtocolPrintButton from "./ProtocolPrintButton";
import styles from "./Protocol.module.css";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import type { ReactNode } from "react";
import type {
  MeetingProtocolDocumentAction,
  MeetingProtocolDocumentDecision,
  MeetingProtocolDocumentModel,
} from "@/lib/meetings/meeting-protocol-document";
import { PROTOCOL_NOT_RECORDED } from "@/lib/meetings/meeting-protocol-labels";
import { formatAgendaHeading } from "@/lib/meetings/agenda-display-order";
import MeetingProtocolBodyText from "@/components/admin/meetings/workspace/MeetingProtocolBodyText";

type Props = {
  model: MeetingProtocolDocumentModel;
  meetingSlug?: string;
};

function SectionHeading({
  index,
  children,
  accentColor,
}: {
  index?: number;
  children: ReactNode;
  accentColor: string;
}) {
  return (
    <h2
      className="mt-5 border-b pb-1 text-sm font-bold text-slate-900 print:break-after-avoid"
      style={{ borderInlineStartColor: accentColor }}
    >
      {index != null ? `${index}. ` : ""}
      {children}
    </h2>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="mt-3 text-base font-semibold text-slate-900 print:break-after-avoid">{children}</h3>;
}

const PROTOCOL_TABLE_HEAD_CLASS =
  "border-b-2 border-slate-300 bg-stone-50 text-[10px] uppercase text-slate-800";
const PROTOCOL_TH_CLASS = "py-1.5 pr-3 font-semibold text-slate-900";

function FieldBlock({
  label,
  children,
  empty,
}: {
  label: string;
  children?: ReactNode;
  empty?: boolean;
}) {
  if (empty) return null;
  return (
    <div className="mt-2 print:break-inside-avoid">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-0.5 text-sm leading-relaxed text-slate-800">{children}</div>
    </div>
  );
}

function DecisionBlock({ decision }: { decision: MeetingProtocolDocumentDecision }) {
  return (
    <div
      className="mt-3 rounded border border-slate-200 bg-slate-50/60 p-3 print:break-inside-avoid"
      data-testid={`protocol-decision-${decision.id}`}
    >
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">Beschluss</p>
      <p className="mt-1 font-semibold text-slate-900">{decision.title}</p>
      {decision.description ? (
        <FieldBlock label="Beschlusswortlaut">
          <MeetingProtocolBodyText text={decision.description} />
        </FieldBlock>
      ) : null}
      {decision.rationale ? (
        <FieldBlock label="Begründung">
          <MeetingProtocolBodyText text={decision.rationale} />
        </FieldBlock>
      ) : null}
      <p className="mt-1.5 text-xs text-slate-600">
        Status: <ProtocolStatus label={decision.statusLabel} />
        {decision.ownerLabel ? ` · Verantwortlich: ${decision.ownerLabel}` : ""}
      </p>
      {decision.approvalRequired ? (
        <div className="mt-1.5 text-xs text-slate-600">
          <p>
            Freigabe: <span className="font-medium">{decision.approvalStatusLabel}</span>
          </p>
          {decision.approvalVotes.length > 0 ? (
            <ul className="mt-1 list-disc pl-4">
              {decision.approvalVotes.map((vote, index) => (
                <li key={index}>
                  {vote.approverLabel}: {vote.decisionLabel}
                  {vote.decidedAtLabel ? ` (${vote.decidedAtLabel})` : ""}
                  {vote.comment ? ` — ${vote.comment}` : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ProtocolStatus({ label }: { label: string }) {
  return <span className={styles.badge} data-sce-status-tone={sceStatusTone(label)}>{label}</span>;
}

function hasDeadline(action: MeetingProtocolDocumentAction) {
  return Boolean(action.dueDateLabel?.trim() && action.dueDateLabel !== PROTOCOL_NOT_RECORDED);
}

function ActionBlock({ action }: { action: MeetingProtocolDocumentAction }) {
  return (
    <div className={styles.action} data-testid={`protocol-action-${action.id}`}>
      <div className={styles.subject}>
        <span className={styles.reference}>Massnahme · {pendenzReference("MASSNAHME", action.id)}</span>
        <p>{action.title}</p>
      </div>
      <div className={styles.owner}>
        <span className={styles.caption}>Verantwortlich</span>
        {action.ownerLabel || PROTOCOL_NOT_RECORDED}
      </div>
      <div className={styles.deadline}>
        <span className={styles.caption}>Termin</span>
        {hasDeadline(action) ? action.dueDateLabel : <span className={styles.undated}>Ohne Termin</span>}
      </div>
      <div className={styles.state}>
        <span className="sr-only">Status </span><ProtocolStatus label={action.statusLabel} />
      </div>
      {(action.description || action.expectedOutcome) && (
        <div className={styles.notes}>
          {action.description && <FieldBlock label="Beschreibung"><MeetingProtocolBodyText text={action.description} /></FieldBlock>}
          {action.expectedOutcome && <FieldBlock label="Erwartetes Ergebnis / Ziel"><MeetingProtocolBodyText text={action.expectedOutcome} /></FieldBlock>}
        </div>
      )}
    </div>
  );
}

function ProtocolClosingSections({ model }: { model: MeetingProtocolDocumentModel }) {
  const hasVotes = model.protocolApprovalVoteRows.length > 0;
  const hasFootnote = Boolean(model.protocolApprovalFootnote);

  return (
    <>
      {hasVotes ? (
        <section data-testid="protocol-approval-votes">
          <SectionHeading accentColor={model.tenantAccentColor}>Protokollfreigabe — Stimmverhalten</SectionHeading>
          <ul className="mt-2 list-disc pl-5 text-sm text-slate-800">
            {model.protocolApprovalVoteRows.map((vote, index) => (
              <li key={index}>
                {vote.approverLabel}: {vote.decisionLabel}
                {vote.decidedAtLabel ? ` (${vote.decidedAtLabel})` : ""}
                {vote.comment ? ` — ${vote.comment}` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hasFootnote ? (
        <p className="mt-3 text-xs text-slate-500" data-testid="protocol-approval-footnote">
          {model.protocolApprovalFootnote}
        </p>
      ) : null}
      <footer
        className="protocol-page-footer mt-8 border-t border-slate-200 pt-3 text-xs text-slate-500 print:break-inside-avoid"
        data-testid="protocol-footer"
      >
        <p>{model.tenantFooterLine}</p>
        <p className="mt-0.5">Exportiert am {model.exportGeneratedAtLabel}</p>
        <p className="mt-0.5 opacity-80">{model.secondaryFooter}</p>
      </footer>
    </>
  );
}

export default function MeetingProtocolPrintView({ model, meetingSlug }: Props) {
  const showApproval = !model.draftBanner && model.showHeaderApprovalState;
  const actions = model.unlinkedActions;
  const openCount = actions.filter(action => sceStatusTone(action.statusLabel) === "open").length;
  const undatedCount = actions.filter(action => !hasDeadline(action) && ["open", "progress", "waiting"].includes(sceStatusTone(action.statusLabel) ?? "")).length;
  const detailIndex = model.agendaOverview.length > 0 ? 4 : 3;

  return (
    <main className={`${styles.canvas} sce-theme-white`} data-sce-theme="white" id="protokoll">
      <nav aria-label="Protokoll" className={styles.toolbar}>
        {meetingSlug && <a href={`/vereinsleitung/meetings/${encodeURIComponent(meetingSlug)}`}><ArrowLeft size={16} aria-hidden /> Zur Sitzung</a>}
        <ProtocolPrintButton />
      </nav>
    <article
      className="sce-protocol-document mx-auto max-w-[210mm] bg-white px-6 py-6 text-[11pt] leading-relaxed text-slate-900 print:bg-white print:px-[15mm] print:py-[10mm] print:text-[10.5pt] print:text-slate-900"
      data-testid="meeting-protocol-print"
    >
      <header className="border-b-2 pb-4 print:break-inside-avoid" style={{ borderColor: model.tenantAccentColor }}>
        <div className="flex items-start gap-4">
          {model.tenantLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={model.tenantLogoUrl}
              alt=""
              className="h-16 w-auto max-w-[120px] shrink-0 object-contain object-left print:h-[22mm]"
            />
          ) : (
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-center text-[10px] font-semibold uppercase text-slate-600 print:h-[22mm] print:w-[22mm]"
              aria-hidden
            >
              {model.tenantName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("")}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xl font-bold tracking-tight text-slate-900 print:text-[16pt]">{model.tenantName}</p>
            <p className="mt-0.5 text-sm font-semibold uppercase tracking-wide text-slate-700">
              <span className={styles.label}>{model.documentLabel}</span>
            </p>
            <h1>{model.meetingTitle}</h1>
            {model.draftBanner ? (
              <p
                className="mt-2 inline-block rounded border px-2 py-1 text-xs font-semibold text-amber-900"
                style={{ borderColor: model.tenantAccentColor, backgroundColor: "rgba(251, 191, 36, 0.12)" }}
                data-testid="protocol-draft-banner"
              >
                {model.draftBanner}
              </p>
            ) : showApproval ? (
              <p className="mt-2 text-xs font-medium text-slate-600" data-testid="protocol-approval-state">
                {model.approvalStateLabel}
              </p>
            ) : null}
          </div>
        </div>

        {model.meetingDescription ? (
          <div className="mt-3 text-sm text-slate-700">
            <MeetingProtocolBodyText text={model.meetingDescription} />
          </div>
        ) : null}
      </header>
      <nav aria-label="Im Protokoll" className={styles.shortcuts}>
        <a href="#teilnehmende">Teilnehmende <span>{model.attendanceRows.length}</span></a>
        {model.agendaOverview.length > 0 && <a href="#traktanden">Traktanden <span>{model.agendaOverview.length}</span></a>}
        {actions.length > 0 && <a href="#massnahmen">Weitere Massnahmen <span>{actions.length}</span></a>}
        {model.referencedPendenzen.length > 0 && <a href="#pendenzen">Pendenzen <span>{model.referencedPendenzen.length}</span></a>}
      </nav>

      <section className="mt-4 print:break-inside-avoid" data-testid="protocol-metadata">
        <SectionHeading index={1} accentColor={model.tenantAccentColor}>
          Sitzungsdetails
        </SectionHeading>
        <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {model.metadataRows.filter(row => !showApproval || row.label !== "Protokollfreigabe").map((row) => (
            <div key={row.label} className="text-sm">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{row.label}</dt>
              <dd className="font-medium text-slate-900">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="teilnehmende" data-testid="protocol-attendance">
        <SectionHeading index={2} accentColor={model.tenantAccentColor}>
          Teilnehmende · {model.attendanceRows.length}
        </SectionHeading>
        {model.attendanceRows.length > 0 ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <thead className="print:table-header-group">
                <tr className={PROTOCOL_TABLE_HEAD_CLASS}>
                  <th scope="col" className={PROTOCOL_TH_CLASS}>Name</th>
                  <th scope="col" className={`${PROTOCOL_TH_CLASS} pr-0`}>Status</th>
                </tr>
              </thead>
              <tbody>
                {model.attendanceRows.map((row, index) => (
                  <tr key={index} className="border-b border-slate-100">
                    <td className="py-1.5 pr-3 text-slate-900">
                      {row.resolvedPerson ? (
                        <PersonPreview name={row.name} club={model.tenantName} imageUrl={row.imageUrl}
                          role={row.roleLabel === PROTOCOL_NOT_RECORDED ? undefined : row.roleLabel}
                          attendance={row.attendanceLabel} />
                      ) : <div className="flex items-center gap-2">
                        <span className="shrink-0 print:hidden"><PersonAvatar name={row.name} imageUrl={row.imageUrl} size={28} /></span>
                        <div className="min-w-0 [overflow-wrap:anywhere]">{row.name}{row.roleLabel !== PROTOCOL_NOT_RECORDED && <small className="block text-slate-600">{row.roleLabel}</small>}</div>
                      </div>}
                    </td>
                    <td><span className={styles.status} data-present={row.attendanceLabel === "Anwesend"}>{row.attendanceLabel}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-600">{PROTOCOL_NOT_RECORDED}</p>
        )}
      </section>

      {model.agendaOverview.length > 0 ? (
        <section id="traktanden" data-testid="protocol-agenda-overview">
          <SectionHeading index={3} accentColor={model.tenantAccentColor}>
            Traktandenübersicht
          </SectionHeading>
          <ul className="mt-2 list-none space-y-0.5 text-sm text-slate-800">
            {model.agendaOverview.map((item) => (
              <li key={item.orderNumber}>
                <a href={`#traktandum-${item.orderNumber}`}>
                  <span>{item.orderNumber}.</span>{item.title}<ArrowDown size={15} aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section data-testid="protocol-agenda-detail">
        <SectionHeading index={detailIndex} accentColor={model.tenantAccentColor}>
          Traktanden im Detail
        </SectionHeading>
        {model.agendaItems.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">{PROTOCOL_NOT_RECORDED}</p>
        ) : (
          <div className="mt-3 space-y-5">
            {model.agendaItems.map((item) => (
              <article
                id={`traktandum-${item.orderNumber}`}
                key={item.id}
                className="print:break-inside-auto"
                data-testid={`protocol-agenda-item-${item.id}`}
              >
                <SubHeading>{formatAgendaHeading(item.orderNumber, item.title)}</SubHeading>
                {item.initiativeTitle ? (
                  <p className="text-xs text-slate-500">Verknüpfte Aufgabe: {item.initiativeTitle}</p>
                ) : null}
                <p className="text-xs text-slate-600">
                  Status: {item.statusLabel}
                  {item.durationLabel ? ` · Geplante Dauer: ${item.durationLabel}` : ""}
                  {item.presenterLabel ? ` · Referent/in: ${item.presenterLabel}` : ""}
                </p>
                {item.backgroundText ? (
                  <FieldBlock label="Hintergrund / Vorbereitung">
                    <MeetingProtocolBodyText text={item.backgroundText} />
                  </FieldBlock>
                ) : null}
                {item.protocolNotes ? (
                  <FieldBlock label="Protokollnotizen">
                    <MeetingProtocolBodyText text={item.protocolNotes} />
                  </FieldBlock>
                ) : null}
                {item.decisions.map((decision) => (
                  <DecisionBlock key={decision.id} decision={decision} />
                ))}
                {item.actions.map((action) => (
                  <ActionBlock key={action.id} action={action} />
                ))}
              </article>
            ))}
          </div>
        )}
      </section>

      {model.unlinkedDecisions.length > 0 ? (
        <section data-testid="protocol-unlinked-decisions">
          <SectionHeading accentColor={model.tenantAccentColor}>Weitere Beschlüsse</SectionHeading>
          {model.unlinkedDecisions.map((decision) => (
            <DecisionBlock key={decision.id} decision={decision} />
          ))}
        </section>
      ) : null}

      {model.unlinkedActions.length > 0 ? (
        <section id="massnahmen" data-testid="protocol-unlinked-actions">
          <SectionHeading accentColor={model.tenantAccentColor}>Weitere Massnahmen</SectionHeading>
          <div className={styles.summary}>
            <span>{actions.length} insgesamt</span>
            <span data-sce-status-tone="open">{openCount} offen</span>
            {undatedCount > 0 && <span data-sce-status-tone="waiting">{undatedCount} ohne Termin</span>}
          </div>
          <div className={styles.actionList}>
            {actions.map(action => <ActionBlock key={action.id} action={action} />)}
          </div>
        </section>
      ) : null}

      {model.referencedPendenzen.length > 0 ? (
        <section id="pendenzen" data-testid="protocol-pendenzen">
          <SectionHeading index={detailIndex + 1} accentColor={model.tenantAccentColor}>
            Pendenzenübersicht
          </SectionHeading>
          <p className="mt-1 text-xs font-medium text-slate-700">{model.pendenzenOverviewFootnote}</p>
          <div className="mt-2 overflow-x-auto">
            <table className={`${styles.pendenzenTable} w-full border-collapse text-left text-sm`}>
              <thead className="print:table-header-group">
                <tr className={PROTOCOL_TABLE_HEAD_CLASS}>
                  <th scope="col" className={PROTOCOL_TH_CLASS}>Titel</th>
                  <th scope="col" className={PROTOCOL_TH_CLASS}>Quelle</th>
                  <th scope="col" className={PROTOCOL_TH_CLASS}>Verantwortlich</th>
                  <th scope="col" className={PROTOCOL_TH_CLASS}>Termin</th>
                  <th scope="col" className={`${PROTOCOL_TH_CLASS} pr-0`}>Status</th>
                </tr>
              </thead>
              <tbody>
                {model.referencedPendenzen.map((row, index) => (
                  <tr key={index} className="border-b border-slate-200">
                    <td className="py-1.5 pr-3 align-top">
                      <span className={styles.reference}>{row.reference}</span>
                      <span className="font-medium text-slate-900">{row.title}</span>
                      {row.compactSummary ? (
                        <p className="mt-0.5 text-xs text-slate-600">{row.compactSummary}</p>
                      ) : null}
                    </td>
                    <td className="py-1.5 pr-3 align-top text-slate-800" data-label="Quelle">{row.sourceTypeLabel}</td>
                    <td className="py-1.5 pr-3 align-top text-slate-800" data-label="Verantwortlich">{row.ownerLabel}</td>
                    <td className="py-1.5 pr-3 align-top text-slate-800" data-label="Termin">{row.dueDateLabel}</td>
                    <td className="py-1.5 align-top text-slate-800" data-label="Status"><ProtocolStatus label={row.statusLabel} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <ProtocolClosingSections model={model} />
    </article>
    <a className={styles.top} href="#protokoll"><ArrowUp size={16} aria-hidden /> Zum Seitenanfang</a>
    </main>
  );
}
