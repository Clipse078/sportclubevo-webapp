import { isRankOrder, RankConflict, saveBacklogOrder } from "@/lib/club-development/backlog-order";
import { NextRequest, NextResponse } from "next/server";
import { InitiativeDisposition, InitiativeStatus } from "@prisma/client";
import { loadInitiativeDeliveryProgressPercentByIds } from "@/lib/club-development/initiative-delivery-progress";
import { listInitiativeBacklog } from "@/lib/club-development/initiative-backlog";
import { loadNextOpenMilestoneByInitiativeIds } from "@/lib/club-development/initiative-workspace-summaries";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";

function parseStatus(raw: string | null): InitiativeStatus[] | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",").map((s) => s.trim()) as InitiativeStatus[];
  const valid = parts.filter((s) => Object.values(InitiativeStatus).includes(s));
  return valid.length > 0 ? valid : undefined;
}

function parseDisposition(raw: string | null): InitiativeDisposition[] | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",").map((s) => s.trim()) as InitiativeDisposition[];
  const valid = parts.filter((s) => Object.values(InitiativeDisposition).includes(s));
  return valid.length > 0 ? valid : undefined;
}

export async function GET(req: NextRequest) {
  const access = await requireStrategicApiContext([
    PERMISSIONS.INITIATIVES_VIEW,
    PERMISSIONS.INITIATIVES_MANAGE,
  ]);
  if (!access.ok) return access.response;

  const search = req.nextUrl.searchParams.get("search") ?? undefined;
  const ownerPersonId = req.nextUrl.searchParams.get("ownerPersonId") ?? undefined;
  const targetId = req.nextUrl.searchParams.get("targetId")?.trim() || undefined;
  const status = parseStatus(req.nextUrl.searchParams.get("status"));
  const disposition = parseDisposition(req.nextUrl.searchParams.get("disposition"));

  try {
    const initiatives = await listInitiativeBacklog(access.context.actor, {
      search,
      ownerPersonId,
      targetId,
      status,
      disposition,
    });
    const tenantId = access.context.actor.tenantId;
    const ids = initiatives.map(row => row.id);
    if (!tenantId || !ids.length) return NextResponse.json({ initiatives: [] });
    const [nextMilestoneById, deliveryProgressById] = await Promise.all([
      loadNextOpenMilestoneByInitiativeIds(tenantId, ids),
      loadInitiativeDeliveryProgressPercentByIds(tenantId, ids),
    ]);

    const payload = initiatives.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      status: row.status,
      owner: row.owner,
      expectedOutcome: row.expectedOutcome,
      backlogPriority: row.backlogPriority,
      disposition: row.disposition,
      dueDate: row.dueDate,
      updatedAt: row.updatedAt,
      deliveryProgressPercent: deliveryProgressById.get(row.id) ?? 0,
      nextMilestone: nextMilestoneById.get(row.id) ?? null,
    }));

    return NextResponse.json({ initiatives: payload });
  } catch (error) {
    console.error("Initiative backlog load failed:", error);
    return NextResponse.json(
      { error: "Backlog konnte nicht geladen werden." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const access = await requireStrategicApiContext([PERMISSIONS.INITIATIVES_MANAGE]);
  if (!access.ok) return access.response;
  const { actor, tenantId } = access.context;
  if (actor.tenantId !== tenantId || !actor.permissionKeys.includes(PERMISSIONS.INITIATIVES_MANAGE)) {
    return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!isRankOrder(body?.order)) {
    return NextResponse.json({ error: "Ungültige Reihenfolge." }, { status: 400 });
  }
  try {
    const changed = await saveBacklogOrder(actor, body.order);
    return NextResponse.json({ changed });
  } catch (error) {
    // Raw bulk writes can report a PostgreSQL serialization failure through P2010.
    const db = error as {code?: string; meta?: {code?: string}} | null;
    if (error instanceof RankConflict || db?.code === "P2034" ||
        (db?.code === "P2010" && ["40001", "40P01"].includes(db.meta?.code ?? ""))) {
      return NextResponse.json({ error: "Der Backlog hat sich geändert. Bitte neu laden und die Reihenfolge prüfen." }, { status: 409 });
    }
    return NextResponse.json({ error: "Speichern fehlgeschlagen." }, { status: 500 });
  }
}
