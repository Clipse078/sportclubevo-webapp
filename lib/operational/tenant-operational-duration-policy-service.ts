import { capacityPreview } from "@/lib/db/preview-capacity";
import { sharedClubRead } from "@/lib/db/shared-club-read";
import { prisma, moduleReadClient } from "@/lib/db/prisma";
import {
  mapTenantOperationalDurationPolicyRow,
  type TenantOperationalDurationPolicyResolved,
} from "./map-tenant-operational-duration-policy";
import { validateTenantOperationalDurationMinutes } from "./validation";

export type {
  OperationalDurationFieldResolved,
  TenantOperationalDurationPolicyResolved,
} from "./map-tenant-operational-duration-policy";

export { mapTenantOperationalDurationPolicyRow, tenantOperationalPolicyToDefaultDurationsMinutes } from "./map-tenant-operational-duration-policy";

async function loadOperationalPolicy(
  tenantId: string,
): Promise<TenantOperationalDurationPolicyResolved> {
  const db = capacityPreview() ? moduleReadClient() : prisma;
  const row = await db.tenantMatchOperationalPolicy.findUnique({
    where: { tenantId },
    select: {
      defaultMatchDurationMinutes: true,
      defaultTrainingDurationMinutes: true,
      defaultTournamentDurationMinutes: true,
    },
  });
  return mapTenantOperationalDurationPolicyRow(row);
}

export type UpsertTenantOperationalDurationPolicyInput = {
  defaultMatchDurationMinutes: number;
  defaultTrainingDurationMinutes: number;
  defaultTournamentDurationMinutes: number;
};

export async function upsertTenantOperationalDurationPolicy(
  tenantId: string,
  input: UpsertTenantOperationalDurationPolicyInput,
): Promise<TenantOperationalDurationPolicyResolved> {
  const defaultMatchDurationMinutes = validateTenantOperationalDurationMinutes(
    input.defaultMatchDurationMinutes,
    "defaultMatchDurationMinutes",
  );
  const defaultTrainingDurationMinutes = validateTenantOperationalDurationMinutes(
    input.defaultTrainingDurationMinutes,
    "defaultTrainingDurationMinutes",
  );
  const defaultTournamentDurationMinutes = validateTenantOperationalDurationMinutes(
    input.defaultTournamentDurationMinutes,
    "defaultTournamentDurationMinutes",
  );

  const row = await prisma.tenantMatchOperationalPolicy.upsert({
    where: { tenantId },
    create: {
      tenantId,
      defaultMatchDurationMinutes,
      defaultTrainingDurationMinutes,
      defaultTournamentDurationMinutes,
    },
    update: {
      defaultMatchDurationMinutes,
      defaultTrainingDurationMinutes,
      defaultTournamentDurationMinutes,
    },
    select: {
      defaultMatchDurationMinutes: true,
      defaultTrainingDurationMinutes: true,
      defaultTournamentDurationMinutes: true,
    },
  });
  return mapTenantOperationalDurationPolicyRow(row);
}

export const getTenantOperationalDurationPolicy = sharedClubRead(loadOperationalPolicy);
