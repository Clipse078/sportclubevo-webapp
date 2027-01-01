"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { changeStaff } from "@/lib/teams/staff-service";
import { staffCommand } from "@/lib/teams/staff";
import { scope } from "./scope";
import { states, validDay } from "./planning";

export async function save(tenant: string, personId: string, day: string, form: FormData) {
  const path = "/dashboard/trainer-staff";
  if (!validDay(day)) redirect(path);
  const state = String(form.get("state") ?? "");
  const season = String(form.get("season") ?? "");
  const ok = await prisma.$transaction(async tx => {
    const ctx = await scope(tx);
    const { tenantId, userId, membershipId } = ctx;
    if (tenant !== tenantId || !await tx.person.findFirst({ where: { ...ctx.people, id: personId }, select: { id: true } })) return false;
    if (season && ctx.allocate) {
      const command = staffCommand.safeParse({ action: "create", personId, role: form.get("role"), readDocuments: false, recordAttendance: false });
      if (!command.success) return false;
      const row = await tx.teamSeason.findFirst({ where: { ...ctx.season, id: season }, select: { teamId: true } });
      if (!row) return false;
      return await changeStaff({ tenantId, membershipId, teamId: row.teamId, teamSeasonId: season }, userId, command.data, tx) === 200;
    }
    if (!ctx.edit || day < ctx.today || !(state === "clear" || Object.hasOwn(states, state))) return false;
    const key = { tenantId, personId, day };
    const where = { tenantId_personId_day: key };
    const before = await tx.staffAvailability.findUnique({ where });
    if ((before?.updatedAt.toISOString() ?? "") !== form.get("version")) return false;
    if (state === "clear") {
      if (!before) return false;
      await tx.staffAvailability.delete({ where });
    } else {
      const data = { state, updatedBy: userId };
      await tx.staffAvailability.upsert({ where, create: { ...key, ...data }, update: data });
    }
    await writeAuditRecord(tx, { tenantId, actorUserId: userId, moduleKey: "teams", entityType: "StaffAvailability",
      entityId: personId + "/" + day, action: state === "clear" ? "DELETE" : before ? "UPDATE" : "CREATE",
      metadataJson: { day, previous: before?.state ?? null, state } });
    return true;
  }, { isolationLevel: "Serializable" }).catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && ["P2034", "P2002"].includes(String(error.code))) return false;
    throw error;
  });
  revalidatePath(path);
  const params = new URLSearchParams({ day, q: String(form.get("q") ?? "").slice(0,80), result: ok ? "ok" : "conflict" });
  redirect(path + "?" + params);
}
