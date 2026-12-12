import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { extractPdfEmbeddedRgbQrCandidates } from "@/lib/billing/swiss-qr-compliance/extract-pdf-embedded-pngs";
import {
  decodeSwissQrPayloadFromRgbSquare,
  assertDecodedPayloadMatchesCanonical,
} from "@/lib/billing/swiss-qr-compliance/decode-swiss-qr-png";
import { formatSwissSlipAmount } from "@/lib/billing/invoice-pdf/render-swiss-payment-slip";
import { renderClubInvoice } from "../pdf";
import {
  eligible,
  includedTax,
  issuerSchema,
  rappen,
  today,
  type Snapshot,
} from "../model";
import { contacts, issue, ledger, operate } from "../service";

const address = {
  name: "FC Beispiel",
  street: "Sportweg",
  houseNumber: "4",
  postalCode: "4051",
  city: "Basel",
  countryCode: "CH",
};
const issuer = { ...address, iban: "CH9300762011623852957", vatId: "" };
const debtor = {
  ...address,
  key: "manual",
  name: "Anna Muster",
  email: "anna@example.invalid",
};
const terms = {
  title: "Mitgliederbeitrag",
  service: "Saison 2026/27",
  batch: "2026-A",
  amountMinor: 18000,
  rate: "none",
  dueOn: "2099-12-31",
} as const;
const snapshot: Snapshot = { issuer, debtor, terms };

it("validates cents, VAT, accounts and reminder boundaries", () => {
  expect(formatSwissSlipAmount(159000)).toBe("1 590.00");
  expect(formatSwissSlipAmount(5)).toBe("0.05");
  expect(rappen("1,05")).toBe(105);
  expect(rappen("1.015")).toBe(0);
  expect(includedTax({ ...terms, amountMinor: 10810, rate: "81" })).toBe(810);
  expect(
    issuerSchema.safeParse({ ...issuer, iban: "CH9300762011623852958" })
      .success,
  ).toBe(false);
  const row = {
    status: "OPEN",
    dispatch: null,
    email: debtor.email,
    sent: true,
    remindedOn: null,
    dueOn: "2026-12-01",
  };
  expect(eligible(row, "remind", row.dueOn)).toBe(false);
  expect(eligible(row, "remind", "2026-12-02")).toBe(true);
  expect(
    eligible({ ...row, remindedOn: "2026-12-02" }, "remind", "2026-12-02"),
  ).toBe(false);
});
it.each(["CH9300762011623852957", "CH0030049000000000049"])(
  "renders SIX payment data %s",
  async (iban) => {
    const result = await renderClubInvoice(
      { ...snapshot, issuer: { ...issuer, iban } },
      "club",
      "invoice-1234",
      "2026-000001",
      "2026-12-01",
    );
    const [image] = extractPdfEmbeddedRgbQrCandidates(result.pdf);
    assertDecodedPayloadMatchesCanonical(
      decodeSwissQrPayloadFromRgbSquare(image),
      result.spcPayload,
    );
    expect(result.spcPayload).toContain(iban);
    expect(result.spcPayload).toContain("180.00");
    expect(result.spcPayload).toContain(iban === issuer.iban ? "SCOR" : "QRR");
    expect(result.spcPayload).toContain(result.reference);
    expect(Buffer.from(result.pdf).subarray(0, 4).toString()).toBe("%PDF");
  },
);
it("runs migration, issue, retries, isolation, private dispatch, reminders and settlement in disposable Postgres", async () => {
  const pg = await PGlite.create();
  await pg.exec(
    readFileSync(
      "prisma/migrations/20261212235000_club_receivables/migration.sql",
      "utf8",
    ),
  );
  const port = 40000 + Math.floor(Math.random() * 10000);
  const server = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1" });
  await server.start();
  const db = new PrismaClient({
    adapter: new PrismaPg({
      host: "127.0.0.1",
      port,
      user: "postgres",
      database: "postgres",
      max: 1,
    }),
  });
  try {
    const ctx = {
      tenantId: "club",
      userId: "manager",
      permissionKeys: new Set(["finance.view", "finance.admin"]),
    };
    await pg.exec(`
      CREATE TYPE "PersonMembershipStatus" AS ENUM ('ACTIVE','ENDED');
      CREATE TYPE "SponsorOrganisationStatus" AS ENUM ('ACTIVE','INACTIVE');
      CREATE TABLE "Person" ("id" text primary key, "tenantId" text, "isActive" boolean, "firstName" text, "lastName" text, email text, "imageUrl" text, street text, "houseNumber" text, "postalCode" text, city text, country text);
      CREATE TABLE "PersonMembership" ("personId" text, "tenantId" text, status "PersonMembershipStatus", "startsAt" timestamp, "endsAt" timestamp);
      CREATE TABLE "SponsorOrganisation" ("id" text primary key,"tenantId" text,name text,status "SponsorOrganisationStatus");
      CREATE TABLE "SponsorContact" ("id" text primary key,"tenantId" text,"sponsorOrganisationId" text,"isActive" boolean,"isPrimary" boolean,email text);
      INSERT INTO "Person" VALUES ('m','club',true,'Alex','Beispiel','m@example.invalid',null,'Sportweg','1','4051','Basel','CH'),
        ('x','other',true,'Outside','Club',null,null,null,null,null,null,null);
      INSERT INTO "PersonMembership" VALUES ('m','club','ACTIVE','2020-01-01',null),('m','club','ACTIVE','2021-01-01',null),('x','club','ACTIVE','2020-01-01',null);
      INSERT INTO "SponsorOrganisation" VALUES ('s','club','Test AG','ACTIVE'),('x','other','Other AG','ACTIVE');
      INSERT INTO "SponsorContact" VALUES ('c','club','s',true,true,'accounts@example.invalid');
    `);
    expect(await contacts(db, ctx)).toEqual([]);
    const authorized = {
      ...ctx,
      permissionKeys: new Set([
        ...ctx.permissionKeys,
        "people.view",
        "sponsoring.view",
      ]),
    };
    const recipients = await contacts(db, authorized);
    expect(recipients).toMatchObject([
      { key: "member:m" },
      { key: "sponsor:s", email: "accounts@example.invalid" },
    ]);
    const other = { ...ctx, tenantId: "other" };
    const send = vi.fn(async () => ({
      provider: "resend" as const,
      from: "club@example.invalid",
      messageId: "accepted",
    }));
    await db.clubInvoiceProfile.create({
      data: { tenantId: "club", issuer, updatedBy: "manager" },
    });
    const run = {
      terms,
      issuer,
      debtors: [
        debtor,
        { ...debtor, name: "Max Test", email: "max@example.invalid" },
      ],
    };
    await expect(
      issue(db, { ...ctx, permissionKeys: new Set() }, run),
    ).rejects.toThrow();
    expect(await issue(db, ctx, run)).toHaveLength(2);
    expect(await issue(db, ctx, run)).toHaveLength(0);
    expect(await ledger(db, other)).toHaveLength(0);
    const [a, b] = await ledger(db, ctx);
    await expect(operate(db, other, a.id, "send", send)).rejects.toThrow();
    await operate(db, ctx, a.id, "send", send);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: a.email,
        attachments: [
          expect.objectContaining({ contentType: "application/pdf" }),
        ],
      }),
    );
    await expect(operate(db, ctx, a.id, "send", send)).rejects.toThrow();
    await db.clubInvoice.update({
      where: { id: a.id },
      data: { issuedOn: "2020-01-01", dueOn: "2020-02-01" },
    });
    await operate(db, ctx, a.id, "remind", send);
    await expect(operate(db, ctx, a.id, "remind", send)).rejects.toThrow();
    await operate(db, ctx, a.id, "paid", send);
    await expect(operate(db, ctx, a.id, "remind", send)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(2);
    await expect(
      issue(db, ctx, {
        ...run,
        debtors: [{ ...debtor, key: "member:foreign" }],
      }),
    ).rejects.toThrow();
    await expect(
      issue(db, ctx, { ...run, terms: { ...terms, amountMinor: 900 } }),
    ).rejects.toThrow();
    await operate(db, ctx, b.id, "void", send);
    expect(await ledger(db, ctx)).toMatchObject([
      { status: "PAID", remindedOn: today() },
      { status: "VOID" },
    ]);
    const batch = await issue(db, authorized, {
      issuer,
      terms: { ...terms, batch: "Season 2027" },
      debtors: [
        recipients[0],
        {
          ...recipients[1],
          street: "Parkweg",
          postalCode: "4000",
          city: "Basel",
        },
      ],
    });
    expect(batch).toHaveLength(2);
    const [third] = await issue(db, ctx, {
      ...run,
      terms: { ...terms, batch: "second" },
      debtors: [debtor],
    });
    const c = (await ledger(db, ctx)).find((r) => r.number === third)!;
    const uncertain = vi.fn(async () => {
      throw new Error("timeout");
    });
    await expect(operate(db, ctx, c.id, "send", uncertain)).rejects.toThrow();
    await expect(operate(db, ctx, c.id, "send", uncertain)).rejects.toThrow();
    expect(uncertain).toHaveBeenCalledTimes(1);
  } finally {
    await db.$disconnect();
    await server.stop();
    await pg.close();
  }
}, 30000);
