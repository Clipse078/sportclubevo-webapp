import { prisma } from "@/lib/db/prisma";
import type { Prisma, SponsorContractStatus } from "@prisma/client";
import { resolveTenantSponsorOrganisation } from "@/lib/sponsoring/sponsor-organisation-service";

import { sponsorReminderCalendarDate } from "./sponsor-contract-reminder-schedule";
import { findSponsorReminderRecipients } from "./sponsor-reminder-recipients";

export class SponsorContractValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SponsorContractValidationError";
  }
}

const CONTRACT_STATUSES: SponsorContractStatus[] = [
  "DRAFT",
  "ACTIVE",
  "PAUSED",
  "TERMINATED",
];

function parseDateOnly(value: string, field: string): Date {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new SponsorContractValidationError(`${field}: Datum im Format YYYY-MM-DD erwartet.`);
  }
  const date = new Date(`${trimmed}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || formatDateOnly(date) !== trimmed) {
    throw new SponsorContractValidationError(`${field}: Ungültiges Datum.`);
  }
  return date;
}

function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseCancellationNoticeDays(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number" && !Number.isInteger(value)) {
    throw new SponsorContractValidationError("Kündigungsfrist muss eine ganze Zahl in Tagen sein.");
  }
  const asNumber = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(asNumber) || !Number.isInteger(asNumber)) {
    throw new SponsorContractValidationError("Kündigungsfrist muss eine ganze Zahl in Tagen sein.");
  }
  if (asNumber < 0) {
    throw new SponsorContractValidationError("Kündigungsfrist darf nicht negativ sein.");
  }
  return asNumber;
}

function assertContractDateRange(startDate: Date, endDate: Date | null) {
  if (endDate && formatDateOnly(endDate) < formatDateOnly(startDate)) {
    throw new SponsorContractValidationError("Enddatum darf nicht vor dem Startdatum liegen.");
  }
}

function assertContractStatus(status: string): SponsorContractStatus {
  if (!CONTRACT_STATUSES.includes(status as SponsorContractStatus)) {
    throw new SponsorContractValidationError("Ungültiger Vertragsstatus.");
  }
  return status as SponsorContractStatus;
}

export async function listSponsorContractsForOrganisation(
  tenantId: string,
  sponsorOrganisationId: string,
) {
  const org = await resolveTenantSponsorOrganisation(tenantId, sponsorOrganisationId);
  if (!org) {
    return null;
  }

  const contracts = await prisma.sponsorContract.findMany({
    where: { tenantId, sponsorOrganisationId },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      cancellationNoticeDays: true,
      internalNotes: true,
      reminderMonthsBefore: true,
      reminderPersonIds: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const personIds = [...new Set(contracts.flatMap((contract) => contract.reminderPersonIds ?? []))];
  const people = personIds.length ? await prisma.person.findMany({
    where: { tenantId, id: { in: personIds } },
    select: { id: true, firstName: true, lastName: true, displayName: true },
  }) : [];

  return contracts.map((contract) => ({
    reminderRecipients: people
      .filter((person) => contract.reminderPersonIds.includes(person.id))
      .map((person) => ({ id: person.id, label: person.displayName || `${person.firstName} ${person.lastName}` })),
    ...contract,
    startDate: formatDateOnly(contract.startDate),
    endDate: contract.endDate ? formatDateOnly(contract.endDate) : null,
  }));
}

export async function resolveTenantSponsorContract(
  tenantId: string,
  contractId: string,
  expectedOrganisationId?: string,
  db: Prisma.TransactionClient = prisma,
) {
  return db.sponsorContract.findFirst({
    where: {
      id: contractId,
      tenantId,
      ...(expectedOrganisationId ? { sponsorOrganisationId: expectedOrganisationId } : {}),
    },
    select: {
      id: true,
      sponsorOrganisationId: true,
      status: true,
      startDate: true,
      endDate: true,
      cancellationNoticeDays: true,
      internalNotes: true,
      reminderMonthsBefore: true,
      reminderPersonIds: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function createSponsorContract(input: {
  tenantId: string;
  sponsorOrganisationId: string;
  status?: string;
  startDate: string;
  endDate?: string | null;
  cancellationNoticeDays?: unknown;
  internalNotes?: string | null;
}) {
  const org = await resolveTenantSponsorOrganisation(input.tenantId, input.sponsorOrganisationId);
  if (!org) {
    return null;
  }

  const startDate = parseDateOnly(input.startDate, "startDate");
  const endDate =
    input.endDate === null || input.endDate === undefined || input.endDate === ""
      ? null
      : parseDateOnly(input.endDate, "endDate");
  assertContractDateRange(startDate, endDate);

  const status = input.status ? assertContractStatus(input.status) : "DRAFT";
  const cancellationNoticeDays = parseCancellationNoticeDays(input.cancellationNoticeDays);
  const internalNotes = input.internalNotes?.trim() || null;

  return prisma.sponsorContract.create({
    data: {
      tenantId: input.tenantId,
      sponsorOrganisationId: input.sponsorOrganisationId,
      status,
      startDate,
      endDate,
      cancellationNoticeDays,
      internalNotes,
    },
    select: { id: true },
  });
}

export async function updateSponsorContract(input: {
  tenantId: string;
  tenantKey?: string;
  sponsorOrganisationId: string;
  contractId: string;
  status?: string;
  startDate?: string;
  endDate?: string | null;
  cancellationNoticeDays?: unknown;
  internalNotes?: string | null;
  reminders?: unknown;
}) {
  return prisma.$transaction(async (tx) => {
    // Serialize updates with dispatch so a due reminder cannot use superseded settings.
    await tx.$queryRaw`SELECT id FROM "SponsorContract"
      WHERE id = ${input.contractId} AND "tenantId" = ${input.tenantId}
      AND "sponsorOrganisationId" = ${input.sponsorOrganisationId} FOR UPDATE`;
    const existing = await resolveTenantSponsorContract(
      input.tenantId, input.contractId, input.sponsorOrganisationId, tx,
    );
    if (!existing) return null;

    const startDate = input.startDate === undefined
      ? existing.startDate
      : parseDateOnly(input.startDate, "Startdatum");
    const endDate = input.endDate === undefined
      ? existing.endDate
      : input.endDate ? parseDateOnly(input.endDate, "Enddatum") : null;
    assertContractDateRange(startDate, endDate);

    const status = input.status === undefined ? existing.status : assertContractStatus(input.status);
    const data: Prisma.SponsorContractUpdateInput = { startDate, endDate, status };
    if (input.cancellationNoticeDays !== undefined) {
      data.cancellationNoticeDays = parseCancellationNoticeDays(input.cancellationNoticeDays);
    }
    if (input.internalNotes !== undefined) {
      data.internalNotes = input.internalNotes?.trim() || null;
    }

    let settingsChanged = false;
    if (input.reminders !== undefined) {
      const { monthsBefore, personIds } = parseReminderSettings(input.reminders);
      settingsChanged = JSON.stringify(monthsBefore) !== JSON.stringify(existing.reminderMonthsBefore)
        || JSON.stringify(personIds) !== JSON.stringify(existing.reminderPersonIds);
      if (settingsChanged && monthsBefore.length) {
        if (!endDate || !input.tenantKey) {
          throw new SponsorContractValidationError("Für Erinnerungen ist ein Enddatum erforderlich.");
        }
        const recipients = await findSponsorReminderRecipients(tx, {
          tenantId: input.tenantId, tenantKey: input.tenantKey,
        }, { personIds });
        if (recipients.length !== personIds.length) {
          throw new SponsorContractValidationError("Eine ausgewählte Person kann keine Sponsoring-Erinnerungen erhalten.");
        }
      }
      data.reminderMonthsBefore = monthsBefore;
      data.reminderPersonIds = personIds;
    }

    if (!endDate) {
      data.reminderMonthsBefore = [];
      data.reminderPersonIds = [];
      data.remindersEligibleFrom = null;
    } else if (
      settingsChanged || status !== existing.status ||
      formatDateOnly(endDate) !== (existing.endDate && formatDateOnly(existing.endDate))
    ) {
      data.remindersEligibleFrom = new Date(sponsorReminderCalendarDate(new Date()));
    }

    // Keep the existing scheduling column synchronized atomically with the contract.
    // Legacy engagements (without a contract link) are deliberately untouched.
    const nextEnd = endDate ? formatDateOnly(endDate) : null;
    const previousEnd = existing.endDate ? formatDateOnly(existing.endDate) : null;
    if (nextEnd !== previousEnd) {
      const linked = await tx.sponsorEngagement.findMany({
        where:{tenantId:input.tenantId,sponsorId:input.sponsorOrganisationId,contractId:input.contractId},
        select:{id:true,annual:true,firstOn:true},
      });
      if (linked.some(row => !nextEnd ? row.annual : nextEnd < row.firstOn || Number(nextEnd.slice(0,4))-Number(row.firstOn.slice(0,4))>10)) {
        throw new SponsorContractValidationError("Vertragsende muss nach der ersten Rechnungsanforderung aller verknüpften Engagements liegen (max. zehn Kalenderjahre Differenz).");
      }
      if (linked.length && nextEnd) await tx.sponsorEngagement.updateMany({
        where:{tenantId:input.tenantId,sponsorId:input.sponsorOrganisationId,contractId:input.contractId},
        data:{endOn:nextEnd},
      });
      if(!nextEnd)for(const row of linked)await tx.sponsorEngagement.updateMany({where:{tenantId:input.tenantId,sponsorId:input.sponsorOrganisationId,contractId:input.contractId,id:row.id,annual:false},data:{endOn:row.firstOn}});
    }
    return tx.sponsorContract.update({
      where: { id: input.contractId },
      data,
      select: { id: true },
    });
  });
}

function parseReminderSettings(value: unknown): { monthsBefore: number[]; personIds: string[] } {
  if (!value || typeof value !== "object" || !("monthsBefore" in value) || !("personIds" in value)) {
    throw new SponsorContractValidationError("Ungültige Erinnerungseinstellungen.");
  }
  const { monthsBefore, personIds } = value;
  if (!Array.isArray(monthsBefore) || monthsBefore.length > 120 ||
    monthsBefore.some((month) => !Number.isSafeInteger(month) || month < 1 || month > 120) ||
    !Array.isArray(personIds) || personIds.length > 25 ||
    personIds.some((id) => typeof id !== "string" || !id.trim() || id.length > 100)) {
    throw new SponsorContractValidationError("Erlaubt sind ganze Monate von 1 bis 120 und bis zu 25 Personen.");
  }
  if (monthsBefore.length && !personIds.length) {
    throw new SponsorContractValidationError("Wähle mindestens eine Person für die Erinnerungen.");
  }

  return {
    monthsBefore: [...new Set<number>(monthsBefore)].sort((a, b) => a - b),
    personIds: monthsBefore.length ? [...new Set<string>(personIds)].sort() : [],
  };
}