import { canIssueSponsorInvoiceHandoff } from "./sponsor-handoff-access";
import { requireFreshSponsorInvoiceAccess } from "./sponsor-handoff-authority";
import { productList } from "./pricing";
import { SPONSOR_BILLING_ADDRESS_SELECT } from "@/lib/sponsoring/sponsor-billing-details";
import { sponsorInvoiceRecipient } from "@/lib/sponsoring/engagements/recipient";
import type { Appearance } from "./theme";
import { ageOn, catalog, pricingSchema, quote } from "./pricing";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { canReviewMembershipFamily } from "./family-access";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import {
  requireFinanceAdmin,
  requireFinanceView,
} from "@/lib/finance/finance-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type {
  OutboundEmailPayload,
  OutboundEmailTransportResult,
} from "@/lib/email/outbound-email-transport";
import {
  debtorSchema,
  invoiceTarget,
  issuerSchema,
  storedIssuerSchema,
  termsSchema,
  eligible,
  today,
  money,
  dateLabel,
  type Contact,
  type Snapshot,
  type Row,
  type Operation,
} from "./model";

export class InvoiceError extends Error {}
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new InvoiceError(message);
}
export function authorize(ctx: FinanceAuthContext) {
  requireFinanceView(ctx);
  requireFinanceAdmin(ctx);
}
/** Assign opaque identities only on an explicitly confirmed catalogue save.
 * The previous snapshot is compared in the write, so a stale tab or a foreign
 * catalogue cannot assign, replace or resurrect an identity. */
export async function saveTariffs(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  raw: unknown,
  previous: unknown,
) {
  authorize(ctx);
  const current = catalog.parse(previous);
  const proposed = catalog.parse(raw);
  const existingIds = new Set(current.flatMap(t => t.id ? [t.id] : []));
  const identifiedNames = new Set(current.filter(t => t.id).map(t => t.name.toLowerCase()));
  if (proposed.some(t => t.id ? !existingIds.has(t.id) : identifiedNames.has(t.name.toLowerCase()))) {
    throw new InvoiceError("Tarif-Identität geändert. Bitte neu laden und erneut prüfen.");
  }
  const tariffs = proposed.map(t => ({ ...t, id: t.id ?? randomUUID() }));
  const write = (client: Pick<PrismaClient, "clubInvoiceProfile">) => client.clubInvoiceProfile.updateMany({
    where: { tenantId: ctx.tenantId, tariffs: { equals: current } },
    data: { tariffs, updatedBy: ctx.userId },
  });
  const keptIds = new Set(tariffs.map(t => t.id));
  const removedIds = [...existingIds].filter(id => !keptIds.has(id));
  // Only removal needs the same profile lock as link creation. Normal edits
  // retain their single CAS query and the linked identity.
  const updated = removedIds.length ? await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "tenantId" FROM "ClubInvoiceProfile" WHERE "tenantId"=${ctx.tenantId} FOR UPDATE`;
    const linked = await tx.membershipTariffLink.findFirst({
      where: { tenantId: ctx.tenantId, tariffId: { in: removedIds } }, select: { id: true },
    });
    if (linked) throw new InvoiceError("Ein Tarif ist mit Mitgliedschaftstypen verknüpft und kann nicht entfernt werden.");
    return write(tx);
  }) : await write(db);
  if (!updated.count) throw new InvoiceError(
    "Vereinsdaten fehlen oder Tarife wurden geändert. Bitte neu laden.",
  );
  return tariffs;
}

export async function saveProducts(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  raw: unknown,
  previous: unknown,
) {
  authorize(ctx);
  const products = productList.parse(raw);
  const result = await db.clubInvoiceProfile.updateMany({
    where: {
      tenantId: ctx.tenantId,
      products: { equals: productList.parse(previous) },
    },
    data: { products, updatedBy: ctx.userId },
  });
  if (!result.count)
    throw new InvoiceError(
      "Katalog geändert oder Bankdaten fehlen. Seite neu laden und nochmals prüfen.",
    );
}

export async function saveIssuer(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  raw: unknown,
  previous: unknown,
) {
  authorize(ctx);
  const { tenantId, userId: updatedBy } = ctx;
  const issuer = issuerSchema.parse(raw);
  // Compare the previously displayed account, preserving concurrent tariff edits.
  const result =
    previous === null
      ? await db.clubInvoiceProfile.createMany({
          data: [{ tenantId, issuer, updatedBy }],
          skipDuplicates: true,
        })
      : await db.clubInvoiceProfile.updateMany({
          where: {
            tenantId,
            issuer: { equals: storedIssuerSchema.parse(previous) },
          },
          data: { issuer, updatedBy },
        });
  assert(
    result.count === 1,
    "Bankdaten wurden inzwischen geändert. Bitte neu laden und erneut prüfen.",
  );
}
export async function contacts(
  db: PrismaClient | Prisma.TransactionClient,
  ctx: FinanceAuthContext,
  keys?: string[],
  households=false,
): Promise<Contact[]> {
  authorize(ctx);
  const { tenantId, permissionKeys } = ctx;
  const now = new Date();
  const ids = (prefix: string) =>
    keys
      ?.filter((k) => k.startsWith(prefix))
      .map((k) => k.slice(prefix.length));
  const validMembership = {
    tenantId,
    status: "ACTIVE" as const,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gte: now } }],
  };
  const showTeams = permissionKeys.has(PERMISSIONS.TEAMS_VIEW);
  const members = ids("member:");
  const sponsors = ids("sponsor:");
  const custom = ids("party:");
  const [people, clubs, saved] = await Promise.all([
    permissionKeys.has(PERMISSIONS.PEOPLE_VIEW) && (!members || members.length)
      ? db.person.findMany({
          where: {
            tenantId,
            isActive: true,
            ...(members ? { id: { in: members } } : {}),
            personMemberships: { some: validMembership },
          },
          select: {
            id: true,
            dateOfBirth: true,
            personMemberships: {
              where: validMembership,
              select: { membershipType: true, id:true, notes:true },
            },
            firstName: true,
            lastName: true,
            email: true,
            imageUrl: true,
            street: true,
            houseNumber: true,
            postalCode: true,
            city: true,
            country: true,
          },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        })
      : [],
    permissionKeys.has(PERMISSIONS.SPONSORING_VIEW) &&
    (!sponsors || sponsors.length)
      ? db.sponsorOrganisation.findMany({
          where: {
            tenantId,
            status: "ACTIVE",
            ...(sponsors ? { id: { in: sponsors } } : {}),
          },
          select: {
            id: true,
            name: true,
            invoiceAddress: true,
            invoiceEmail: true,
            ...SPONSOR_BILLING_ADDRESS_SELECT,
            contacts: {
              where: { tenantId, isActive: true, isPrimary: true },
              select: { email: true },
              take: 2,
            },
          },
          orderBy: { name: "asc" },
        })
      : [],
    !keys || keys.length ? db.clubFinanceParty.findMany({
      where:{tenantId,...(keys ? {OR:[{source:{in:keys}},{id:{in:custom ?? []}}]} : {})},
      select:{id:true,name:true,email:true,source:true,customer:true,archived:true,address:true},
    }) : [],
  ]);
  const bySource=new Map(saved.filter(p=>p.source).map(p=>[p.source,p]));
  const divisions = new Map<string,Set<string>>();
  const teamsByPerson = new Map<string, { id: string; name: string }[]>();
  if (showTeams && people.length) {
    const squads = await db.playerSquadMember.findMany({
      where: {
        personId: { in: people.map((p) => p.id) },
        status: "ACTIVE",
        teamSeason: {
          status: "ACTIVE",
          team: { tenantId, isActive:true },
          season: { isActive: true },
        },
      },
      select: {
        personId: true,
        teamSeason: { select: { team: { select: { id: true, name: true, category:true } } } },
      },
    });
    for (const squad of squads) {
      const list = teamsByPerson.get(squad.personId) ?? [];
      const {id,name,category} = squad.teamSeason.team;
      if (!list.some(team=>team.id===id)) list.push({id,name});
      if (category) {
        const values = divisions.get(squad.personId) ?? new Set<string>();
        values.add(category.charAt(0).toUpperCase()+category.slice(1).toLowerCase().replaceAll("_"," "));
        divisions.set(squad.personId,values);
      }
      teamsByPerson.set(squad.personId, list);
    }
  }
  const related=new Map<string,Set<string>>();
  if(households&&people.length&&canReviewMembershipFamily(ctx)){
    const ids=people.map(p=>p.id),members=new Set(ids);
    const links=await db.guardianRelationship.findMany({
      where:{tenantId,childPersonId:{in:ids},childPerson:{tenantId,isActive:true},guardianPerson:{tenantId,isActive:true}},
      select:{childPersonId:true,guardianPerson:{select:{id:true}}}
    });
    const homes=new Map<string,Set<string>>();
    for(const {guardianPerson:{id:g},childPersonId:c} of links){
      if(!homes.has(g))homes.set(g,new Set(members.has(g)?[g]:[]));
      homes.get(g)!.add(c);
    }
    for(const home of homes.values())for(const id of home){
      if(!related.has(id))related.set(id,new Set());
      for(const key of home)related.get(id)!.add("member:"+key);
    }
  }
  const sourceContacts:Contact[] = [
    ...people.map((p) => ({
      key: "member:" + p.id,
      name: [p.firstName, p.lastName].join(" "),
      email: p.email ?? "",
      imageUrl: p.imageUrl,
      categories: [
        ...new Set(p.personMemberships.map((m) => m.membershipType)),
      ],
      relatedKeys:related.has(p.id)?Array.from(related.get(p.id)!):undefined,
      groupLabels: [...new Set([
        ...(divisions.get(p.id) ?? []),
        ...p.personMemberships.flatMap(m=>{
          const label = m.id?.startsWith("csv-membership-") && m.notes?.match(/^CSV-Kategorie: ([^\r\n]{1,80})$/u);
          return label ? [label[1]] : [];
        }),
      ])],
      age: ageOn(p.dateOfBirth, today()),
      teams: teamsByPerson.get(p.id) ?? [],
      street: p.street ?? "",
      houseNumber: p.houseNumber ?? "",
      postalCode: p.postalCode ?? "",
      city: p.city ?? "",
      countryCode: /^(schweiz|switzerland|suisse|svizzera)$/i.test(
        p.country ?? "",
      )
        ? "CH"
        : p.country?.toUpperCase() || "CH",
    })),
    ...clubs.map(c => sponsorInvoiceRecipient(c, bySource.get("sponsor:"+c.id))),
  ];
  return [
    ...sourceContacts.filter(original=>!bySource.get(original.key)?.archived).map(original=>{
      const p=bySource.get(original.key);
      if(original.key.startsWith("sponsor:") || !p || p.archived || !p.customer)return original;
      return {...original,...(p.address as object),email:p.email};
    }),
    ...saved.filter(p=>!p.source&&p.customer&&!p.archived).map(p=>({
      key:"party:"+p.id,name:p.name,email:p.email,
      ...(p.address as Pick<Contact,"street"|"houseNumber"|"postalCode"|"city"|"countryCode">),
    })),
  ];
}
export async function ledger(
  db: PrismaClient,
  ctx: FinanceAuthContext,
): Promise<Row[]> {
  authorize(ctx);
  const data = await db.clubInvoice.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: { number: "desc" },
    select: {
      id: true,
      target: true,
      number: true,
      batch: true,
      status: true,
      amountMinor: true,
      issuedOn: true,
      dueOn: true,
      reference: true,
      snapshot: true,
      sentAt: true,
      remindedOn: true,
      dispatch: true,
      events: {
        where: { tenantId: ctx.tenantId },
        orderBy: { createdAt: "desc" },
        select: { kind: true, detail: true, createdAt: true },
      },
    },
  });
  return data.map(({ snapshot, events, sentAt, ...row }) => {
    const { debtor, terms } = snapshot as Snapshot;
    return {
      ...row,
      name: debtor.name,
      service:terms.service,
      memberKeys:ctx.permissionKeys.has(PERMISSIONS.PEOPLE_VIEW)?(snapshot as {memberKeys?:string[]}).memberKeys:undefined,
      email: debtor.email,
      title: terms.title,
      sent: !!sentAt,
      events: events.map(({ kind, detail, createdAt }) => ({
        kind,
        detail,
        date: createdAt.toISOString(),
      })),
    };
  });
}

export async function issue(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  input: {
    pricing?: unknown;
    terms: unknown;
    debtors: unknown;
    issuer: unknown;
  },
  appearance?: Appearance,
  checkpoint?: { id: string; version: number; end: number; total: number },
  sponsorRequest?: { id: string; version: number; tenantKey: string },
) {
  authorize(ctx);
  if (sponsorRequest) {
    assert(sponsorRequest.tenantKey && sponsorRequest.id && Number.isSafeInteger(sponsorRequest.version) && sponsorRequest.version >= 0 &&
      canIssueSponsorInvoiceHandoff(ctx), "Kein Zugriff auf Sponsoring-Rechnungsanforderungen.");
  }
  const { tenantId, userId: actorId } = ctx;
  const issuedOn = today();
  const terms = termsSchema.parse(input.terms);
  const debtors = debtorSchema.array().min(1).max(10).parse(input.debtors);
  if (sponsorRequest) assert(debtors.length === 1 && debtors[0].key.startsWith("sponsor:"), "Sponsoring-Anfrage benötigt genau einen Sponsor.");
  const issuer = issuerSchema.parse(input.issuer);
  assert(terms.dueOn >= issuedOn, "Fälligkeit liegt in der Vergangenheit.");
  assert(terms.rate === "none" || issuer.vatId, "MWST-Nummer fehlt.");
  const pricing =
    input.pricing === undefined ? null : pricingSchema.parse(input.pricing);
  if (pricing?.desk || pricing?.review.some(row => row.family)) assert(canReviewMembershipFamily(ctx), "Familienbeziehungen dürfen nicht geprüft werden.");
  const allowed = new Map(
    (
      await contacts(
        db,
        ctx,
        debtors.map((d) => d.key),
      )
    ).map((c) => [c.key, c] as const),
  );
  const batch = terms.batch.toLowerCase().replace(/\s+/g, " ");
  const year = issuedOn.slice(0, 4);
  // The PDF renderer is needed only for an explicit issue operation, never for contact or ledger reads.
  // Load it before holding any write locks.
  const { renderClubInvoice } = await import("./pdf");
  return db.$transaction(
    async (tx) => {
      if (sponsorRequest) {
        await requireFreshSponsorInvoiceAccess(tx,ctx,sponsorRequest.tenantKey,"issue");
      }
      if (checkpoint) {
        const claimed = await tx.clubInvoiceRun.updateMany({
          where: {
            id: checkpoint.id,
            tenantId,
            actorId,
            version: checkpoint.version,
            status: "queued",
            processed: checkpoint.end - debtors.length,
            total: checkpoint.total,
            activeKey: batch,
          },
          data: { version: { increment: 1 } },
        });
        assert(claimed.count === 1, "Lauf wurde bereits verarbeitet.");
      }
      // Lock only this club's profile during annual number allocation.
      await tx.$queryRaw`SELECT "tenantId" FROM "ClubInvoiceProfile" WHERE "tenantId"=${tenantId} FOR UPDATE`;
      const profile = await tx.clubInvoiceProfile.findUnique({
        where: { tenantId },
      });
      assert(
        profile &&
          JSON.stringify(issuerSchema.parse(profile.issuer)) ===
            JSON.stringify(issuer),
        "Bitte Vereinsdaten speichern oder neu laden.",
      );
      const rules = catalog.parse(profile.tariffs);
      assert(
        !pricing?.automatic ||
          ctx.permissionKeys.has(PERMISSIONS.TEAMS_VIEW) ||
          !rules.some((t) => t.team),
        "Teamrechte für diese Tarife fehlen.",
      );
      const memberTargets=debtors.map(d=>d.key).filter(k=>k.startsWith("member:"));
      if (pricing?.desk) {
        // The client cannot assert that an adult has no related member. Check the
        // same active-tenant relationship invariant immediately before issuance.
        const ids=memberTargets.map(key=>key.slice(7));
        const day=new Date();
        const linked=await tx.guardianRelationship.findFirst({where:{tenantId,
          childPerson:{tenantId,isActive:true},guardianPerson:{tenantId,isActive:true},
          OR:[{childPersonId:{in:ids}},{guardianPersonId:{in:ids},childPerson:{personMemberships:{some:{tenantId,status:"ACTIVE",startsAt:{lte:day},OR:[{endsAt:null},{endsAt:{gte:day}}]}}}}],
        },select:{id:true}});
        assert(!linked,"Zahlungspflichtige erneut prüfen. Familienrechnung verwenden.");
      }
      if(memberTargets.length && (pricing?.automatic||terms.title.toLowerCase().startsWith("mitgliederbeitrag")||batch.startsWith("mitgliederbeitrag"))){
        const prior=await tx.clubInvoice.findMany({where:{tenantId,status:{not:"VOID"},OR:[{batch},{snapshot:{path:["terms","service"],equals:terms.service}}]},select:{snapshot:true,target:true,batch:true}});
        assert(!prior.some(p=>p.batch!==batch&&memberTargets.includes(p.target)&&p.batch.startsWith("mitgliederbeitrag")),"Beitrag für diesen Zeitraum bereits erstellt.");
        assert(!prior.some(p=>(p.snapshot as {memberKeys?:string[]}).memberKeys?.some(k=>memberTargets.includes(k))),"Bereits in einer Familienrechnung enthalten.");
      }
      for (const d of debtors) {
        if(d.key.startsWith("sponsor:")){
          const sponsorId=d.key.slice(8);
          const active=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "SponsorOrganisation" WHERE "tenantId"=${tenantId} AND id=${sponsorId} AND status='ACTIVE' FOR SHARE`;
          assert(active.length===1,"Sponsor nicht mehr aktiv.");
        }
        if(!d.key.startsWith("party:")) continue;
        const partyId=d.key.slice(6);
        const active=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "ClubFinanceParty" WHERE "tenantId"=${tenantId} AND id=${partyId} AND customer AND NOT archived FOR SHARE`;
        assert(active.length===1,"Debitor nicht mehr aktiv.");
      }
      const last = await tx.clubInvoice.findFirst({
        where: { tenantId, number: { startsWith: year + "-" } },
        orderBy: { number: "desc" },
        select: { number: true },
      });
      let seq = Number(last?.number.slice(-6) ?? 0);
      const numbers: string[] = [];
      for (const debtor of debtors) {
        assert(
          debtor.key === "manual" || allowed.has(debtor.key),
          "Empfänger nicht mehr verfügbar.",
        );
        const target = invoiceTarget(debtor);
        const previous = await tx.clubInvoice.findUnique({
          where: { tenantId_batch_target: { tenantId, batch, target } },
          select: { number: true, snapshot: true },
        });
        if(pricing?.desk){
          const current=allowed.get(debtor.key);
          assert(pricing.automatic&&current?.age!=null&&current.age>=18&&current.key.startsWith("member:")&&terms.batch==="Mitgliederbeitrag "+terms.service,"Mitglied und Zeitraum erneut prüfen.");
        }
        const review = pricing?.review.find((r) => r.key === debtor.key);
        const result =
          pricing && review
            ? quote(
                allowed.get(debtor.key) ?? debtor,
                terms,
                pricing,
                rules,
                review.family,
              )
            : null;
        if (pricing)
          assert(
            result &&
              !result.error &&
              JSON.stringify(result.lines) === JSON.stringify(review?.lines),
            "Preis geändert. Lauf neu prüfen: " + debtor.name,
          );
        const calculated = result
          ? { ...terms, amountMinor: result.amountMinor }
          : terms;
        const snapshot = {
          issuer,
          debtor,
          terms: calculated,
          ...(result ? { lines: result.lines } : {}),
        };
        if (previous) {
          assert(!sponsorRequest, "Anfrage bereits fakturiert. Bitte neu laden.");
          const prior = previous.snapshot as Snapshot;
          assert(
            JSON.stringify(debtorSchema.parse(prior.debtor)) ===
              JSON.stringify(debtor) &&
              JSON.stringify(termsSchema.parse(prior.terms)) ===
                JSON.stringify(calculated) &&
              JSON.stringify(
                prior.lines?.map((l) => [l.name, l.amountMinor, l.quantity]),
              ) ===
                JSON.stringify(
                  result?.lines.map((l) => [l.name, l.amountMinor, l.quantity]),
                ) &&
              JSON.stringify(issuerSchema.parse(prior.issuer)) ===
                JSON.stringify(issuer),
            "Dieser Lauf enthält bereits eine andere Rechnung für " +
              debtor.name +
              ".",
          );
          continue;
        }
        assert(++seq <= 999999, "Nummernkreis erschöpft.");
        const number = year + "-" + String(seq).padStart(6, "0");
        const id = randomUUID();
        const output = await renderClubInvoice(
          snapshot,
          tenantId,
          id,
          number,
          issuedOn,
          appearance,
        ).catch(() => {
          throw new InvoiceError(
            "QR-Daten oder Textlänge prüfen: " + debtor.name,
          );
        });
        await tx.clubInvoice.create({
          data: {
            tenantId,
            id,
            number,
            batch,
            target,
            snapshot,
            reference: output.reference,
            amountMinor: calculated.amountMinor,
            issuedOn,
            dueOn: terms.dueOn,
            pdf: Buffer.from(output.pdf),
            events: {
              create: { actorId, kind: "Erstellt", detail: terms.batch },
            },
          },
          select: { id: true },
        });
        if (sponsorRequest) {
          const linked = await tx.clubInvoiceRequest.updateMany({
            where: { tenantId, id: sponsorRequest.id, state: "REQUESTED", invoiceId: null,
              workflowVersion:sponsorRequest.version,
              engagement: { tenantId, sponsorId: debtor.key.slice(8), amountMinor: calculated.amountMinor, sponsor: { tenantId, status:"ACTIVE" } } },
            data: { invoiceId: id, state: "ISSUED", workflowVersion:{increment:1} },
          });
          assert(linked.count === 1, "Anfrage bereits verarbeitet oder geändert.");
        }
        numbers.push(number);
      }
      if (checkpoint) {
        await tx.clubInvoiceRun.update({
          where: { id: checkpoint.id, tenantId },
          data: {
            processed: checkpoint.end,
            issued: { increment: numbers.length },
            ...(checkpoint.end === checkpoint.total
              ? { status: "done", activeKey: null, payload: {} }
              : {}),
          },
        });
      }
      return numbers;
    },
    { timeout: 25000 },
  );
}

type Send = (
  payload: OutboundEmailPayload,
) => Promise<OutboundEmailTransportResult>;
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export async function operate(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  id: string,
  action: Operation,
  send: Send,
) {
  authorize(ctx);
  const { tenantId, userId: actorId } = ctx;
  const where = { tenantId, id };
  const row = await db.clubInvoice.findFirst({ where });
  assert(row, "Rechnung nicht gefunden.");
  const { issuer, debtor, terms } = row.snapshot as Snapshot;
  const day = today();
  assert(
    eligible({ ...row, sent: !!row.sentAt, email: debtor.email }, action, day),
    "Aktion nicht mehr verfügbar. Bitte aktualisieren.",
  );
  const log = (kind: string, detail: string) => ({ actorId, kind, detail });
  const guard = {
    ...where,
    status: "OPEN",
    dispatch: null,
    sentAt: row.sentAt,
    remindedOn: row.remindedOn,
  };
  if (action === "paid" || action === "void") {
    await db.clubInvoice.update({
      where: guard,
      data: {
        status: action === "paid" ? "PAID" : "VOID",
        events: {
          create: log(
            action === "paid" ? "Bezahlt" : "Storniert",
            money(row.amountMinor),
          ),
        },
      },
      select: { id: true },
    });
    return;
  }
  const reminder = action === "remind";
  const kind = reminder ? "Zahlungserinnerung" : "Rechnung";
  const key = id + "-" + action + (reminder ? "-" + day : "");
  await db.clubInvoice.update({
    where: guard,
    data: {
      dispatch: key,
      events: { create: log(kind + " gestartet", debtor.email) },
    },
    select: { id: true },
  });
  const title = kind + " " + row.number;
  const body = reminder
    ? "Wir möchten Sie freundlich an die offene Rechnung erinnern. Falls Sie bereits bezahlt haben, betrachten Sie diese Nachricht bitte als gegenstandslos."
    : "Im Anhang finden Sie Ihre Rechnung mit QR-Zahlteil.";
  const lines = [
    issuer.name,
    title,
    "Guten Tag " + debtor.name,
    body,
    terms.title,
    money(row.amountMinor) + " · Fällig am " + dateLabel(row.dueOn),
    "Vielen Dank, " + issuer.name,
  ];
  try {
    const result = await send({
      to: debtor.email,
      subject: issuer.name + " · " + title,
      text: lines.join("\n\n"),
      html:
        '<div style="font:16px/1.6 Arial;background:#faf6ef;padding:28px">' +
        lines
          .map((s, i) =>
            i === 1 ? "<h2>" + escape(s) + "</h2>" : "<p>" + escape(s) + "</p>",
          )
          .join("") +
        "</div>",
      attachments: [
        {
          filename: "Rechnung-" + row.number + ".pdf",
          content: Buffer.from(row.pdf),
          contentType: "application/pdf",
        },
      ],
      idempotencyKey: key,
    });
    await db.clubInvoice.update({
      where: { ...where, dispatch: key },
      data: {
        dispatch: null,
        ...(reminder ? { remindedOn: day } : { sentAt: new Date() }),
        events: {
          create: log(
            kind + " angenommen",
            debtor.email + " · " + result.messageId,
          ),
        },
      },
      select: { id: true },
    });
  } catch {
    // Unknown provider outcome. Keep the claim to avoid silently sending twice.
    await db.clubInvoiceEvent.create({
      data: { invoiceId: id, tenantId, ...log("Versand prüfen", key) },
    });
    throw new InvoiceError(
      "Versandstatus unklar. Vor erneutem Versand prüfen.",
    );
  }
}
