import { prisma } from "@/lib/db/prisma";
import type { WochenplanPlanDto } from "./plan-types";

export type PlanRow = {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  isActive: boolean;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
};

export function planToDto(row: PlanRow): WochenplanPlanDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    isDefault: row.isDefault,
    isActive: row.isActive,
    displayOrder: row.displayOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
  };
}

export async function listWochenplanPlans(tenantId: string): Promise<WochenplanPlanDto[]> {
  const plans = await prisma.wochenplanPlan.findMany({
    where: { tenantId, archivedAt: null },
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
  });
  return plans.map((p) => planToDto(p));
}
