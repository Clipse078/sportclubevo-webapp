import { prisma } from "@/lib/db/prisma";
import type { WeekplannerPlanDto } from "./plan-types";

export type PlanRow = {
  id: string;
  tenantId: string;
  weekId: string;
  name: string;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  isActive: boolean;
  wochenplanPlanId: string | null;
  _count?: { allocations: number };
};

export function planToDto(row: PlanRow): WeekplannerPlanDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    weekId: row.weekId,
    name: row.name,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    isActive: row.isActive,
    wochenplanPlanId: row.wochenplanPlanId,
  };
}

export async function listWeekplannerPlans(
  tenantId: string,
  weekId: string,
): Promise<WeekplannerPlanDto[]> {
  const plans = await prisma.weekplannerPlan.findMany({
    where: { tenantId, weekId, archivedAt: null },
    orderBy: [{ createdAt: "asc" }],
  });
  return plans.map((p) => planToDto(p));
}
