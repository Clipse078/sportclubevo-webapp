import { prisma } from "@/lib/db/prisma";
import type { SponsorContractStatus } from "@prisma/client";
import { resolveTenantSponsorOrganisation } from "@/lib/sponsoring/sponsor-organisation-service";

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
  if (Number.isNaN(date.getTime())) {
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
  if (endDate && endDate.getTime() < startDate.getTime()) {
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
      createdAt: true,
      updatedAt: true,
    },
  });

  return contracts.map((contract) => ({
    ...contract,
    startDate: formatDateOnly(contract.startDate),
    endDate: contract.endDate ? formatDateOnly(contract.endDate) : null,
  }));
}

export async function resolveTenantSponsorContract(
  tenantId: string,
  contractId: string,
  expectedOrganisationId?: string,
) {
  return prisma.sponsorContract.findFirst({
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
  sponsorOrganisationId: string;
  contractId: string;
  status?: string;
  startDate?: string;
  endDate?: string | null;
  cancellationNoticeDays?: unknown;
  internalNotes?: string | null;
}) {
  const existing = await resolveTenantSponsorContract(
    input.tenantId,
    input.contractId,
    input.sponsorOrganisationId,
  );
  if (!existing) {
    return null;
  }

  const startDate =
    input.startDate !== undefined
      ? parseDateOnly(input.startDate, "startDate")
      : existing.startDate;
  let endDate = existing.endDate;
  if (input.endDate !== undefined) {
    endDate =
      input.endDate === null || input.endDate === ""
        ? null
        : parseDateOnly(input.endDate, "endDate");
  }
  assertContractDateRange(startDate, endDate);

  const data: {
    status?: SponsorContractStatus;
    startDate?: Date;
    endDate?: Date | null;
    cancellationNoticeDays?: number | null;
    internalNotes?: string | null;
  } = { startDate, endDate };

  if (input.status !== undefined) {
    data.status = assertContractStatus(input.status);
  }
  if (input.cancellationNoticeDays !== undefined) {
    data.cancellationNoticeDays = parseCancellationNoticeDays(input.cancellationNoticeDays);
  }
  if (input.internalNotes !== undefined) {
    data.internalNotes = input.internalNotes?.trim() || null;
  }

  return prisma.sponsorContract.update({
    where: { id: input.contractId },
    data,
    select: { id: true },
  });
}