import { prisma } from "@/lib/db/prisma";
import type { Prisma, SponsorOrganisationStatus } from "@prisma/client";
import { isMissingSponsorVisibilityColumn } from "./sponsor-channel-schema";
import { normalizeSponsorDetails, SponsorDetailValidationError, SPONSOR_BILLING_ADDRESS_SELECT, SPONSOR_COMPANY_DETAIL_SELECT, SPONSOR_COMPANY_ADDRESS_KEYS, type SponsorDetails, type SponsorDetailInput } from "./sponsor-billing-details";
import { collectSponsorLabels, normalizeSponsorLabels, SponsorLabelValidationError, collectSponsorLabelColors, normalizeSponsorLabelColorChanges } from "./sponsor-labels";

export async function listSponsorOrganisationsForTenant(tenantId: string) {
  return prisma.sponsorOrganisation.findMany({
    where: { tenantId },
    select: {
      id: true,
      name: true,
      logoUrl: true,
      labels: true,
      status: true,
      categoryId: true,
      category: { select: { id: true, name: true } },
      _count: { select: { contacts: { where: { isActive: true } } } },
      updatedAt: true,
    },
    orderBy: [{ status: "asc" }, { name: "asc" }],
  });
}

export async function getSponsorOrganisationDetail(tenantId: string, organisationId: string) {
  const where = { id: organisationId, tenantId };
  const select = {
      id: true,
      name: true,
      status: true,
      notes: true,
      _count: {select:{engagements:{where:{tenantId,display:true}}}},
      websiteUrl: true,
      ...SPONSOR_COMPANY_DETAIL_SELECT,
      invoiceAddress: true,
      invoiceAddressSameAsCompany: true,
      ...SPONSOR_BILLING_ADDRESS_SELECT,
      invoiceEmail: true,
      labels: true,
      logoUrl: true,
      categoryId: true,
      category: { select: { id: true, name: true } },
      createdAt: true,
      updatedAt: true,
      contacts: {
        orderBy: [{ isPrimary: "desc" }, { lastName: "asc" }, { firstName: "asc" }],
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          isActive: true,
          isPrimary: true,
          personId: true,
          updatedAt: true,
          communicationPreferences: {
            select: {
              id: true,
              channel: true,
              explicitState: true,
              category: true,
            },
          },
        },
      },
  } satisfies Prisma.SponsorOrganisationSelect;
  try {
    const row = await prisma.sponsorOrganisation.findFirst({
      where, select: { ...select, infoboardVisible: true, websiteVisible: true },
    });
    return row ? { ...row, channelVisibilityAvailable: true } : null;
  } catch (error) {
    if (!isMissingSponsorVisibilityColumn(error)) throw error;
    // Preview can precede the guarded database migration. Read exactly the
    // existing authorised fields, without assuming consent for new channels.
    const row = await prisma.sponsorOrganisation.findFirst({ where, select });
    return row ? { ...row, infoboardVisible: null, websiteVisible: false, channelVisibilityAvailable: false } : null;
  }
}

export async function listActiveSponsorCategories(tenantId: string) {
  return prisma.sponsorCategory.findMany({
    where: { tenantId, isActive: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listSponsorLabelsForTenant(tenantId: string) {
  const rows = await prisma.sponsorOrganisation.findMany({ where: { tenantId }, select: { labels: true }, orderBy: { name: "asc" } });
  return collectSponsorLabels(rows);
}

export async function listSponsorLabelColorsForTenant(tenantId: string) {
  const rows = await prisma.sponsorLabelColor.findMany({ where: { tenantId }, select: { labelKey: true, color: true } });
  return collectSponsorLabelColors(rows);
}

async function validatedSponsorLabels(tenantId: string, labels: unknown) {
  try {
    // Reject invalid input before issuing the tenant-local vocabulary query.
    const validated = normalizeSponsorLabels(labels);
    return validated.length ? normalizeSponsorLabels(validated, await listSponsorLabelsForTenant(tenantId)) : [];
  } catch (error) {
    // Unexpected database failures must not be misrepresented as validation errors.
    if (error instanceof SponsorLabelValidationError) {
      throw new SponsorOrganisationValidationError(error.message);
    }
    throw error;
  }
}

async function assertTenantCategory(tenantId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const category = await prisma.sponsorCategory.findFirst({
    where: { id: categoryId, tenantId, isActive: true },
    select: { id: true },
  });
  if (!category) {
    throw new SponsorOrganisationValidationError("Kategorie nicht gefunden.");
  }
}

export class SponsorOrganisationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SponsorOrganisationValidationError";
  }
}

function validatedDetails(input: SponsorDetailInput, existing?: SponsorDetails) {
  try {
    return normalizeSponsorDetails(input, existing);
  } catch (error) {
    if (error instanceof SponsorDetailValidationError) throw new SponsorOrganisationValidationError(error.message);
    throw error;
  }
}

export async function createSponsorOrganisation(input: SponsorDetailInput & {
  tenantId: string;
  name: string;
  status?: SponsorOrganisationStatus;
  categoryId?: string | null;
  notes?: string | null;
  labels?: unknown;
}) {
  const name = input.name.trim();
  if (!name || name.length>160) {
    throw new SponsorOrganisationValidationError("Name ist erforderlich (max. 160 Zeichen).");
  }
  await assertTenantCategory(input.tenantId, input.categoryId);
  const labels = input.labels === undefined ? [] : await validatedSponsorLabels(input.tenantId, input.labels);
  return prisma.sponsorOrganisation.create({
    data: {
      tenantId: input.tenantId,
      name,
      status: input.status ?? "ACTIVE",
      categoryId: input.categoryId ?? null,
      notes: input.notes?.trim() || null,
      labels,
      ...validatedDetails(input),
    },
    select: { id: true },
  });
}

export async function updateSponsorOrganisation(input: SponsorDetailInput & {
  expectedRevision?: unknown;
  tenantId: string;
  organisationId: string;
  name?: string;
  status?: SponsorOrganisationStatus;
  categoryId?: string | null;
  notes?: string | null;
  labels?: unknown;
  labelColorChanges?: unknown;
}) {
  const existing = await prisma.sponsorOrganisation.findFirst({
    where: { id: input.organisationId, tenantId: input.tenantId },
    select: { id: true, invoiceAddressSameAsCompany: true, ...SPONSOR_COMPANY_DETAIL_SELECT, updatedAt: true },
  });
  if (!existing) {
    return null;
  }

  if (input.expectedRevision !== undefined && input.expectedRevision !== existing.updatedAt.toISOString()) {
    throw new SponsorOrganisationValidationError("Sponsorendaten wurden zwischenzeitlich geändert. Bitte neu laden.");
  }

  if (input.categoryId !== undefined) {
    await assertTenantCategory(input.tenantId, input.categoryId);
  }

  const data: {
    name?: string;
    status?: SponsorOrganisationStatus;
    categoryId?: string | null;
    notes?: string | null;
    labels?: string[];
  } = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name || name.length>160) {
      throw new SponsorOrganisationValidationError("Name ist erforderlich (max. 160 Zeichen).");
    }
    data.name = name;
  }
  if (input.status !== undefined) data.status = input.status;
  if (input.categoryId !== undefined) data.categoryId = input.categoryId;
  if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
  if (input.labels !== undefined) data.labels = await validatedSponsorLabels(input.tenantId, input.labels);

  const details = { ...data, ...validatedDetails(input, existing) };
  // Address edits use an optimistic lease so a concurrent change cannot break the linked address.
  const addressEdit = input.invoiceAddressSameAsCompany !== undefined || input.invoiceBillingAddress !== undefined || SPONSOR_COMPANY_ADDRESS_KEYS.some(key => input[key] !== undefined);
  // Keep prior clients compatible. The profile supplies the version it displayed.
  // Check again in the actual write, including the shared-colour transaction.
  const guardRevision = addressEdit || input.expectedRevision !== undefined;
  const where = { id: input.organisationId, tenantId: input.tenantId, ...(guardRevision ? { updatedAt: existing.updatedAt } : {}) };
  try {
  if (input.labelColorChanges === undefined) {
    return await prisma.sponsorOrganisation.update({ where, data: details, select: { id: true } });
  }

  // The organisation and shared colors are committed together. Validate against
  // the final, tenant-scoped assignment while its update lock is held.
  return await prisma.$transaction(async tx => {
    const updated = await tx.sponsorOrganisation.update({ where, data: details, select: { id: true, labels: true } });
    let changes: ReturnType<typeof normalizeSponsorLabelColorChanges>;
    try {
      changes = normalizeSponsorLabelColorChanges(input.labelColorChanges, updated.labels);
    } catch (error) {
      if (error instanceof SponsorLabelValidationError) throw new SponsorOrganisationValidationError(error.message);
      throw error;
    }
    // Fixed order avoids lock inversions for simultaneous editors. At most 30 explicit changes.
    for (const { labelKey, color } of changes.sort((a, b) => a.labelKey < b.labelKey ? -1 : a.labelKey > b.labelKey ? 1 : 0)) {
      await tx.sponsorLabelColor.upsert({
        where: { tenantId_labelKey: { tenantId: input.tenantId, labelKey } },
        create: { tenantId: input.tenantId, labelKey, color },
        update: { color },
      });
    }
    return { id: updated.id };
  });
  } catch (error) {
    if (input.name!==undefined && typeof error==="object" && error!==null && "code" in error && error.code==="P2002") throw new SponsorOrganisationValidationError("Ein Sponsor mit diesem Namen existiert bereits.");
    if (guardRevision && typeof error === "object" && error !== null && "code" in error && error.code === "P2025") throw new SponsorOrganisationValidationError("Sponsorendaten wurden zwischenzeitlich geändert. Bitte neu laden.");
    throw error;
  }
}

export async function resolveTenantSponsorOrganisation(tenantId: string, organisationId: string) {
  return prisma.sponsorOrganisation.findFirst({
    where: { id: organisationId, tenantId },
    select: { id: true, name: true },
  });
}

export async function resolveTenantSponsorContact(
  tenantId: string,
  contactId: string,
  expectedOrganisationId?: string,
) {
  const contact = await prisma.sponsorContact.findFirst({
    where: {
      id: contactId,
      tenantId,
      ...(expectedOrganisationId ? { sponsorOrganisationId: expectedOrganisationId } : {}),
    },
    select: {
      id: true,
      sponsorOrganisationId: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      isActive: true,
      isPrimary: true,
      personId: true,
    },
  });
  return contact;
}

export async function createSponsorContact(input: {
  tenantId: string;
  sponsorOrganisationId: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  isPrimary?: boolean;
  isActive?: boolean;
  personId?: string | null;
}) {
  const org = await resolveTenantSponsorOrganisation(input.tenantId, input.sponsorOrganisationId);
  if (!org) {
    return null;
  }

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!firstName || !lastName) {
    throw new SponsorOrganisationValidationError("Vor- und Nachname sind erforderlich.");
  }

  const contact = await prisma.sponsorContact.create({
    data: {
      tenantId: input.tenantId,
      sponsorOrganisationId: input.sponsorOrganisationId,
      firstName,
      lastName,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      isPrimary: input.isPrimary ?? false,
      isActive: input.isActive ?? true,
      personId: input.personId ?? null,
    },
    select: { id: true },
  });

  if (input.isPrimary) {
    await prisma.sponsorContact.updateMany({
      where: {
        tenantId: input.tenantId,
        sponsorOrganisationId: input.sponsorOrganisationId,
        id: { not: contact.id },
      },
      data: { isPrimary: false },
    });
  }

  return contact;
}

export async function updateSponsorContact(input: {
  tenantId: string;
  sponsorOrganisationId: string;
  contactId: string;
  firstName?: string;
  lastName?: string;
  email?: string | null;
  phone?: string | null;
  isPrimary?: boolean;
  isActive?: boolean;
}) {
  const existing = await resolveTenantSponsorContact(
    input.tenantId,
    input.contactId,
    input.sponsorOrganisationId,
  );
  if (!existing) {
    return null;
  }

  const data: {
    firstName?: string;
    lastName?: string;
    email?: string | null;
    phone?: string | null;
    isPrimary?: boolean;
    isActive?: boolean;
  } = {};

  if (input.firstName !== undefined) {
    const firstName = input.firstName.trim();
    if (!firstName) {
      throw new SponsorOrganisationValidationError("Vorname ist erforderlich.");
    }
    data.firstName = firstName;
  }
  if (input.lastName !== undefined) {
    const lastName = input.lastName.trim();
    if (!lastName) {
      throw new SponsorOrganisationValidationError("Nachname ist erforderlich.");
    }
    data.lastName = lastName;
  }
  if (input.email !== undefined) data.email = input.email?.trim() || null;
  if (input.phone !== undefined) data.phone = input.phone?.trim() || null;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.isPrimary !== undefined) data.isPrimary = input.isPrimary;

  const updated = await prisma.sponsorContact.update({
    where: { id: input.contactId },
    data,
    select: { id: true },
  });

  if (input.isPrimary === true) {
    await prisma.sponsorContact.updateMany({
      where: {
        tenantId: input.tenantId,
        sponsorOrganisationId: input.sponsorOrganisationId,
        id: { not: input.contactId },
      },
      data: { isPrimary: false },
    });
  }

  return updated;
}
