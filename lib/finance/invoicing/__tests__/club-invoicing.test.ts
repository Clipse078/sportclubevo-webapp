import {registerData,updateRegister} from "../register";
import {pilotRecommended,reviewPilot,setPilotRequest} from "../bank-onboarding";
import { receiveStatement } from "../bank-statement";
import { reconcile } from "../reconcile";
import { productList, addProduct } from "../pricing";
import { saveProducts } from "../service";
import { queueRun, controlRun, listRuns, processNext } from "../runs";
import { fallback } from "../theme";
import { changeGroup, matchesGroup } from "../groups";
import { loadTenantPublicationLogo } from "@/lib/finance/artifacts/finance-publication-pdf/publication-pdf-images";
import { ageOn, quote, catalog } from "../pricing";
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
import { contacts, issue, ledger, operate, saveIssuer } from "../service";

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
it.each(["CH9300762011623852957", "CH9730049000000000049"])(
  "renders SIX payment data %s",
  async (iban) => {
    const logo = await loadTenantPublicationLogo(
      "/images/logos/fc-allschwil.png",
      true,
    );
    expect(logo?.mime).toBe("image/png");
    const result = await renderClubInvoice(
      { ...snapshot, issuer: { ...issuer, iban } },
      "club",
      "invoice-1234",
      "2026-000001",
      "2026-12-01",
      {
        logo:
          "data:image/png;base64," +
          Buffer.from(logo!.bytes).toString("base64"),
        primary: "#0044ba",
        secondary: "#ffffff",
        unavailable: false,
      },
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
it(
  "runs migration, issue, retries, isolation, private dispatch, reminders and settlement in disposable Postgres",
  async () => {
    const pg = await PGlite.create();
    await pg.exec(
      readFileSync(
        "prisma/migrations/20261212235000_club_receivables/migration.sql",
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        "prisma/migrations/20261213003000_club_tariffs/migration.sql",
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        "prisma/migrations/20261213020000_club_invoice_runs/migration.sql",
        "utf8",
      ),
    );
    await pg.exec(
      readFileSync(
        "prisma/migrations/20261213030000_club_invoice_products/migration.sql",
        "utf8",
      ),
    );
    const port = 40000 + Math.floor(Math.random() * 10000);
    await pg.exec(
      readFileSync(
        "prisma/migrations/20261213153000_club_bank_links/migration.sql",
        "utf8",
      ),
    );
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
      await pg.exec('CREATE TABLE "Tenant" ("id" text primary key); INSERT INTO "Tenant" VALUES (\'club\'),(\'other\');');
      await pg.exec(readFileSync("prisma/migrations/20261213201000_club_finance_parties/migration.sql","utf8"));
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
      CREATE TABLE "GuardianRelationship" (id text primary key, "tenantId" text, "childPersonId" text, "guardianPersonId" text);
      CREATE TABLE "SponsorOrganisation" ("id" text primary key,"tenantId" text,name text,status "SponsorOrganisationStatus");
      -- Columns from the sponsor labels and finance handoff migrations, in the disposable fixture only.
      ALTER TABLE "SponsorOrganisation" ADD COLUMN "invoiceAddress" text, ADD COLUMN "invoiceEmail" text,
        ADD COLUMN "invoiceStreet" text, ADD COLUMN "invoiceHouseNumber" text, ADD COLUMN "invoicePostalCode" text,
        ADD COLUMN "invoiceCity" text, ADD COLUMN "invoiceCountryCode" text;
      CREATE TABLE "SponsorContact" ("id" text primary key,"tenantId" text,"sponsorOrganisationId" text,"isActive" boolean,"isPrimary" boolean,email text);
      INSERT INTO "Person" VALUES ('m','club',true,'Alex','Beispiel','m@example.invalid',null,'Sportweg','1','4051','Basel','CH'),
        ('x','other',true,'Outside','Club',null,null,null,null,null,null,null);
      INSERT INTO "PersonMembership" VALUES ('m','club','ACTIVE','2020-01-01',null),('m','club','ACTIVE','2021-01-01',null),('x','club','ACTIVE','2020-01-01',null);
      INSERT INTO "SponsorOrganisation" ("id","tenantId",name,status) VALUES ('s','club','Test AG','ACTIVE'),('x','other','Other AG','ACTIVE');
      INSERT INTO "SponsorContact" VALUES ('c','club','s',true,true,'accounts@example.invalid');
    `);
      await pg.exec(`
      CREATE TYPE "PersonMembershipType" AS ENUM ('ACTIVE_MEMBER','PASSIVE_MEMBER','HONORARY_MEMBER','OTHER');
      ALTER TABLE "PersonMembership" ADD "id" text DEFAULT gen_random_uuid()::text;
      ALTER TABLE "PersonMembership" ADD "membershipType" "PersonMembershipType" DEFAULT 'ACTIVE_MEMBER';
      ALTER TABLE "PersonMembership" ADD notes text;
      ALTER TABLE "Person" ADD "dateOfBirth" timestamp DEFAULT '2014-09-01';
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
      await pg.exec(`
      CREATE TYPE "PlayerSquadStatus" AS ENUM ('ACTIVE');
      CREATE TYPE "TeamSeasonStatus" AS ENUM ('ACTIVE');
      CREATE TYPE "TeamCategory" AS ENUM ('JUNIOREN');
      CREATE TABLE "Team" (id text primary key,"tenantId" text,name text,"isActive" boolean DEFAULT true, category "TeamCategory" DEFAULT 'JUNIOREN');
      CREATE TABLE "Season" (id text primary key,"isActive" boolean);
      CREATE TABLE "TeamSeason" (id text primary key,"teamId" text,"seasonId" text,status "TeamSeasonStatus");
      CREATE TABLE "PlayerSquadMember" (id text primary key,"personId" text,"teamSeasonId" text,status "PlayerSquadStatus");
      INSERT INTO "Team" (id,"tenantId",name) VALUES ('t','club','U16'),('u','other','Test');
      INSERT INTO "Season" VALUES ('now',true);
      INSERT INTO "TeamSeason" VALUES ('ts','t','now','ACTIVE'),('us','u','now','ACTIVE');
      INSERT INTO "PlayerSquadMember" VALUES ('one','m','ts','ACTIVE'),('two','m','us','ACTIVE');
    `);
      expect(recipients[0].teams).toEqual([]);
      const teamCtx = {
        ...authorized,
        permissionKeys: new Set([...authorized.permissionKeys, "teams.view"]),
      };
      expect((await contacts(db, teamCtx))[0].teams).toEqual([
        { id: "t", name: "U16" },
      ]);
      const other = { ...ctx, tenantId: "other" };
      await pg.exec(readFileSync("prisma/migrations/20261213183000_bank_onboarding/migration.sql","utf8"));
      expect(pilotRecommended("fc-allschwil",null)).toBe(true);
      expect(pilotRecommended("other",null)).toBe(false);
      expect(pilotRecommended("fc-allschwil",{bank:"Another bank"})).toBe(false);
      await setPilotRequest(db,ctx,true);
      await setPilotRequest(db,ctx,true);
      expect(await db.clubBankOnboarding.count()).toBe(1);
      expect(await db.clubBankOnboarding.count({where:{tenantId:other.tenantId}})).toBe(0);
      const request=await db.clubBankOnboarding.findFirstOrThrow();
      const operator={...db,userRole:{findFirst:async()=>({id:"super"})}} as unknown as PrismaClient;
      const denied={...db,userRole:{findFirst:async()=>null}} as unknown as PrismaClient;
      await expect(reviewPilot(denied,"someone","club","REQUESTED",request.updatedAt.toISOString())).rejects.toThrow();
      expect(await reviewPilot(operator,"operator","club","REQUESTED",request.updatedAt.toISOString())).toBe(true);
      await setPilotRequest(db,ctx,true);
      const reviewedRequest=await db.clubBankOnboarding.findFirstOrThrow();
      expect(reviewedRequest.state).toBe("REVIEW");
      await setPilotRequest(db,ctx,false);
      expect(await reviewPilot(operator,"operator","club","REVIEW",reviewedRequest.updatedAt.toISOString())).toBe(false);
      expect(await db.clubBankLink.count()).toBe(0);

      const send = vi.fn(async () => ({
        provider: "resend" as const,
        from: "club@example.invalid",
        messageId: "accepted",
      }));
      const design = {
        ...issuer,
        primary: "#0055bb",
        secondary: "#338899",
        bank: "Musterbank",
      };
      await expect(
        saveIssuer(db, { ...ctx, permissionKeys: new Set() }, design, null),
      ).rejects.toThrow();
      await expect(
        saveIssuer(db, ctx, { ...design, primary: "invalid" }, null),
      ).rejects.toThrow();
      await saveIssuer(db, ctx, design, null);
      await expect(saveIssuer(db, ctx, issuer, null)).rejects.toThrow();
      await expect(saveIssuer(db, other, issuer, design)).rejects.toThrow();
      await saveIssuer(db, ctx, issuer, design);
      const products = productList.parse([
        { category: "Ausrüstung", name: "Trikot", amountMinor: 6500 },
      ]);
      await expect(
        saveProducts(db, { ...ctx, permissionKeys: new Set() }, products, []),
      ).rejects.toThrow();
      await saveIssuer(db, other, issuer, null);
      await saveProducts(db, ctx, products, []);
      expect(
        (
          await db.clubInvoiceProfile.findUniqueOrThrow({
            where: { tenantId: "other" },
          })
        ).products,
      ).toEqual([]);
      await expect(saveProducts(db, ctx, [], [])).rejects.toThrow(/Katalog/);
      const revised = [{ ...products[0], amountMinor: 7000 }];
      await saveProducts(db, ctx, revised, products);
      expect(
        (
          await db.clubInvoiceProfile.findUniqueOrThrow({
            where: { tenantId: "club" },
          })
        ).products,
      ).toEqual(revised);
      await saveProducts(db, ctx, [], revised);
      await expect(saveIssuer(db, ctx, design, design)).rejects.toThrow();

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
      const tariffs = catalog.parse([
        {
          name: "Junioren",
          category: "ACTIVE_MEMBER",
          team: "",
          min: 0,
          max: 99,
          amountMinor: 18000,
          discount: 3000,
        },
      ]);
      await db.clubInvoiceProfile.update({
        where: { tenantId: "club" },
        data: { tariffs },
      });
      const options = {
        automatic: true,
        extras: [{ name: "Shirt", amountMinor: 2000, quantity: 2 }],
      };
      const member = recipients[0];
      const reviewed = quote(member, terms, options, tariffs, true);
      expect(reviewed.amountMinor).toBe(19000);
      const enhanced = {
        terms: { ...terms, batch: "Junioren" },
        issuer,
        debtors: [member],
        pricing: {
          ...options,
          review: [{ key: member.key, family: true, lines: reviewed.lines }],
        },
      };
      await expect(issue(db, authorized, enhanced)).rejects.toThrow(/Familienbeziehungen/);
      const familyReviewer = { ...authorized, permissionKeys: new Set([...authorized.permissionKeys, "people.contact.view"]) };
      await expect(issue(db, { ...familyReviewer, deniedPermissionKeys: new Set(["people.contact.view"]) }, enhanced)).rejects.toThrow(/Familienbeziehungen/);
      const desk={
        ...enhanced,
        terms:{...terms,batch:"Mitgliederbeitrag "+terms.service},
        pricing:{...options,desk:true,review:[{key:member.key,family:false,lines:quote(member,terms,options,tariffs,false).lines}]},
      };
      const priorCount=(await ledger(db,ctx)).length;
      await expect(issue(db, authorized, desk)).rejects.toThrow(/Familienbeziehungen/);
      await pg.exec(`
        INSERT INTO "GuardianRelationship" VALUES ('foreign-link','club','m','x');
      `);
      // Foreign relationship is not considered: the existing adult-age gate
      // still rejects the synthetic minor. No invoice is written.
      await expect(issue(db, familyReviewer, desk)).rejects.toThrow(/Mitglied und Zeitraum/);
      await pg.exec(`
        INSERT INTO "Person" ("id","tenantId","isActive","firstName","lastName") VALUES ('child-fixture','club',true,'Synthetic','Child');
        INSERT INTO "PersonMembership" ("personId","tenantId","status","startsAt") VALUES ('child-fixture','club','ACTIVE','2020-01-01');
        INSERT INTO "GuardianRelationship" VALUES ('related','club','child-fixture','m');
      `);
      await expect(issue(db, familyReviewer, desk)).rejects.toThrow(/Zahlungspflichtige erneut prüfen/);
      expect((await ledger(db,ctx)).length).toBe(priorCount);
      await pg.exec(`
        DELETE FROM "GuardianRelationship" WHERE id IN ('foreign-link','related');
        DELETE FROM "PersonMembership" WHERE "personId"='child-fixture';
        DELETE FROM "Person" WHERE id='child-fixture';
      `);
      expect(await issue(db, familyReviewer, enhanced)).toHaveLength(1);
      expect(await issue(db, familyReviewer, enhanced)).toHaveLength(0);
      expect((await ledger(db, ctx))[0].amountMinor).toBe(19000);
      reviewed.lines[0].amountMinor = 1;
      await expect(issue(db, familyReviewer, enhanced)).rejects.toThrow(/Preis/);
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
      const positions = [
        { name: "Beitrag", amountMinor: 18000, quantity: 1 },
        { name: "Shirt", amountMinor: 2000, quantity: 2 },
      ];
      const itemized = {
        ...run,
        terms: { ...terms, batch: "positions", amountMinor: 22000 },
        pricing: {
          automatic: false,
          itemized: true,
          extras: positions,
          review: run.debtors.map((p) => ({
            key: p.key,
            family: false,
            lines: positions,
          })),
        },
      };
      const issued = await issue(db, ctx, itemized);
      expect(issued).toHaveLength(2);
      const created = (await ledger(db, ctx)).filter((row) =>
        issued.includes(row.number),
      );
      expect(created.map((row) => row.amountMinor)).toEqual([22000, 22000]);
      expect(new Set(created.map((row) => row.reference)).size).toBe(2);
      expect(await issue(db, ctx, itemized)).toHaveLength(0);
      const entry = (ref: string, id = "TX1") =>
        `<Ntry><Amt Ccy="CHF">220.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>${today()}</Dt></BookgDt><NtryDtls><TxDtls><Refs><AcctSvcrRef>${id}</AcctSvcrRef></Refs><RmtInf><Strd><CdtrRefInf><Ref>${ref}</Ref></CdtrRefInf></Strd></RmtInf></TxDtls></NtryDtls></Ntry>`;
      const report = (entries: string) =>
        `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>${issuer.iban}</IBAN></Id></Acct>${entries}</Stmt></BkToCstmrStmt></Document>`;
      const item = entry(created[0].reference);
      const xml = report(item);
      const preview = await reconcile(db, ctx, xml, "preview");
      expect(preview.lines[0].reason).toBe("");
      expect(
        (await reconcile(db, other, xml, "preview")).lines[0].reason,
      ).toBeTruthy();
      // Simulate a second issuer using the same reference, amount and bank ID.
      const source = await db.clubInvoice.findUniqueOrThrow({
        where: { id: created[0].id },
      });
      const businessIban = "CH5604835012345678009";
      const business = await db.clubInvoice.create({
        data: {
          ...source,
          id: "business-invoice",
          tenantId: other.tenantId,
          snapshot: { ...snapshot, issuer: { ...issuer, iban: businessIban } },
          sentAt: new Date(),
          issuedOn: "2019-12-01",
          dueOn: "2020-01-01",
        },
      });
      const businessFile = xml.replace(issuer.iban, businessIban);
      const work = await reconcile(db, other, businessFile, "preview");
      expect(work.lines[0].reason).toBe("");
      expect((await reconcile(db, ctx, businessFile, "preview")).lines[0].reason)
        .toBe("Konto abweichend");
      expect((await reconcile(db, other, xml, "preview")).lines[0].reason)
        .toBe("Konto abweichend");
      await expect(reconcile(db, other, businessFile, preview.token)).rejects.toThrow();
      expect((await reconcile(db, other, businessFile, work.token)).applied).toBe(1);
      expect((await reconcile(db, other, businessFile, "preview")).lines[0].reason)
        .toBe("Bereits verbucht");
      const blocked = vi.fn(async () => { throw new Error("Unexpected mail"); });
      await expect(operate(db, other, business.id, "remind", blocked))
        .rejects.toThrow(/Aktion/);
      expect(blocked).not.toHaveBeenCalled();
      expect(await db.clubInvoice.findUnique({ where: { id: source.id } }))
        .toMatchObject({ status: "OPEN" });
      for (const bad of [
        report(item + item),
        xml.replace("220.00", "219"),
        xml.replace("BOOK", "PDNG"),
        xml.replace("CRDT", "DBIT"),
        xml.replace(issuer.iban, "CH00"),
        xml.replace("<Sts>", "<RvslInd>true</RvslInd><Sts>"),
      ]) {
        expect(
          (await reconcile(db, ctx, bad, "preview")).lines[0].reason,
        ).toBeTruthy();
      }
      await expect(
        reconcile(db, ctx, xml + " ", preview.token),
      ).rejects.toThrow();
      const notification = xml
        .replace("053.", "054.")
        .replaceAll("BkToCstmrStmt", "BkToCstmrDbtCdtNtfctn")
        .replaceAll("Stmt", "Ntfctn");
      expect(
        (await reconcile(db, ctx, notification, "preview")).lines[0].reason,
      ).toBe("");
      expect((await reconcile(db, ctx, xml, preview.token)).applied).toBe(1);
      expect((await reconcile(db, ctx, notification, "preview")).lines[0].reason)
        .toBe("Bereits verbucht");
      await expect(reconcile(db, ctx, xml, preview.token)).rejects.toThrow();
      expect(
        (
          await reconcile(
            db,
            ctx,
            report(entry(created[1].reference)),
            "preview",
          )
        ).lines[0].reason,
      ).toBe("Bereits verbucht");
      expect(
        (await ledger(db, ctx))
          .find((r) => r.id === created[0].id)
          ?.events.some((e) => e.kind === "Bankzahlung"),
      ).toBe(true);
      const link = await db.clubBankLink.create({
        data: {
          id: "test-link",
          tenantId: ctx.tenantId,
          provider: "mock",
          bank: "Test",
          actorId: ctx.userId,
          permission: "test",
          state: "ACTIVE",
        },
      });
      const feed = report(
        entry(created[1].reference, "TX2") + entry("RF99UNKNOWN", "TX3"),
      ).replace(
        "</Acct>",
        `</Acct><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="CHF">435.75</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>${today()}</Dt></Dt></Bal>`,
      );
      await expect(
        receiveStatement(db, other, link.id, feed),
      ).rejects.toThrow();
      expect(await receiveStatement(db, ctx, link.id, feed)).toBe(1);
      expect(await receiveStatement(db, ctx, link.id, feed)).toBe(0);
      const stored = await db.clubBankStatement.findFirstOrThrow({
        where: { linkId: link.id },
      });
      expect(stored.balance).toBe(BigInt(43575));
      expect(stored.exceptions).toHaveLength(1);
      await db.clubBankLink.update({
        where: { id: link.id },
        data: { state: "STOPPED" },
      });
      await expect(receiveStatement(db, ctx, link.id, feed)).rejects.toThrow();
      const size = process.env.SCE_TEST_LARGE_RUN === "1" ? 800 : 11;
      await pg.exec(`
      INSERT INTO "Person" ("id","tenantId","isActive","firstName","lastName","street","houseNumber","postalCode","city","country")
      SELECT 'q'||i,'club',true,'Test','Person'||i,'Sportweg','1','4051','Basel','CH' FROM generate_series(1,${size}) i;
      INSERT INTO "PersonMembership" ("personId","tenantId","status","startsAt")
      SELECT 'q'||i,'club','ACTIVE','2020-01-01' FROM generate_series(1,${size}) i;
    `);
      const members = Array.from({ length: size }, (_, i) => ({
        ...debtor,
        key: "member:q" + (i + 1),
        name: "Test Person" + (i + 1),
      }));
      const queued = {
        ...itemized,
        terms: { ...itemized.terms, batch: "annual" },
        debtors: members,
        pricing: {
          ...itemized.pricing,
          review: members.map((p) => ({
            key: p.key,
            family: false,
            lines: positions,
          })),
        },
      };
      const allow = async () => new Set(authorized.permissionKeys);
      await expect(queueRun(db, authorized, {...queued,pricing:{...queued.pricing,desk:true}}, fallback)).rejects.toThrow(/Familienbeziehungen/);
      await expect(queueRun(db, authorized, {...queued,pricing:{...queued.pricing,review:queued.pricing.review.map(row=>({...row,family:true}))}}, fallback)).rejects.toThrow(/Familienbeziehungen/);
      await expect(queueRun(db, {...familyReviewer,deniedPermissionKeys:new Set(["people.contact.view"])}, {...queued,pricing:{...queued.pricing,desk:true}}, fallback)).rejects.toThrow(/Familienbeziehungen/);
      expect(await listRuns(db, authorized)).toHaveLength(0);
      await queueRun(db, authorized, queued, fallback);
      await expect(queueRun(db, authorized, queued, fallback)).rejects.toThrow(
        /bereits/,
      );
      expect(await listRuns(db, other)).toHaveLength(0);
      expect(await processNext(db, allow)).toBe("advanced");
      expect((await listRuns(db, authorized))[0]).toMatchObject({
        processed: 10,
        issued: 10,
        status: "queued",
      });
      expect(await processNext(db, async () => new Set<string>())).toBe(
        "paused",
      );
      const [paused] = await listRuns(db, authorized);
      expect(paused.processed).toBe(10);
      await expect(
        controlRun(db, other, paused.id, paused.version, "retry"),
      ).rejects.toThrow();
      await controlRun(db, authorized, paused.id, paused.version, "retry");
      await expect(
        controlRun(db, authorized, paused.id, paused.version, "stop"),
      ).rejects.toThrow();
      for (let i = 10; i < size; i += 10)
        expect(await processNext(db, allow)).toBe("advanced");
      expect(await processNext(db, allow)).toBe("idle");
      {
      const party={...debtor,name:"Beispiel Digital",customer:true,supplier:true};
      const create={op:"save",record:party};
      const id=await updateRegister(db,ctx,create);
      expect((await registerData(db,other)).parties).toHaveLength(0);
      await expect(updateRegister(db,ctx,{...create,record:{...party,name:" beispiel  digital "}})).rejects.toThrow();
      await expect(registerData(db,{...ctx,permissionKeys:new Set()})).rejects.toThrow();
      const save={op:"save",id,version:1,record:{...party,name:"Beispiel Digital AG"}};
      await updateRegister(db,ctx,save);
      await expect(updateRegister(db,ctx,save)).rejects.toThrow();
      const entryBill={op:"bill",id,version:2,number:"INV 01",title:"Hosting",currency:"CHF",issuedOn:"2026-01-01",dueOn:"2026-01-30",amountMinor:10000,evidence:"Dokument 123"};
      await expect(updateRegister(db,other,entryBill)).rejects.toThrow();
      await expect(updateRegister(db,ctx,{...entryBill,amountMinor:-1})).rejects.toThrow();
      await updateRegister(db,ctx,entryBill);
      await expect(updateRegister(db,ctx,{...entryBill,version:3,number:"inv01"})).rejects.toThrow();
      const [bill]=(await registerData(db,ctx)).bills;
      const approval={op:"approve",id:bill.id};
      const manager={...ctx,permissionKeys:new Set([...ctx.permissionKeys,"finance.commitment.approve"])};
      const reviewer={...manager,userId:"approver"};
      const payment={op:"paid",id:bill.id,paidOn:"2026-02-01",note:"Bank receipt"};
      await expect(updateRegister(db,ctx,payment)).rejects.toThrow();
      await expect(updateRegister(db,manager,approval)).rejects.toThrow();
      await expect(updateRegister(db,{...ctx,userId:"second"},approval)).rejects.toThrow();
      const archive={op:"archive",id,version:3,archived:true};
      await expect(updateRegister(db,ctx,archive)).rejects.toThrow();
      await updateRegister(db,reviewer,approval);
      await expect(updateRegister(db,other,payment)).rejects.toThrow();
      await updateRegister(db,ctx,payment);
      await expect(updateRegister(db,ctx,payment)).rejects.toThrow();
      expect((await registerData(db,ctx)).bills[0]).toMatchObject({status:"PAID",note:"Bank receipt"});
      await updateRegister(db,ctx,archive);
      expect(await contacts(db,ctx,["party:"+id])).toHaveLength(0);
      await updateRegister(db,ctx,{...archive,version:4,archived:false});
      const [person]=await contacts(db,ctx,["party:"+id]);
      expect(person.name).toBe("Beispiel Digital AG");
      await issue(db,ctx,{issuer,terms:{...terms,batch:"register"},debtors:[person]});
      expect((await ledger(db,ctx)).find(r=>r.target===person.key)?.amountMinor).toBe(18000);
      await expect(updateRegister(db,ctx,{...archive,version:5})).rejects.toThrow();
      await updateRegister(db,ctx,{...entryBill,version:5,number:"INV 02",currency:"EUR"});
      const secondBill=(await registerData(db,ctx)).bills.find(x=>x.number==="INV 02")!;
      await updateRegister(db,ctx,{op:"void",id:secondBill.id,status:"PENDING",note:"Double entry"});
      expect((await registerData(db,ctx)).bills.filter(b=>b.status==="VOID")).toHaveLength(1);
      }

      expect((await listRuns(db, authorized))[0]).toMatchObject({
        status: "done",
        processed: size,
        issued: size,
      });
      expect((await db.clubInvoiceRun.findFirstOrThrow()).payload).toEqual({});
      const annual = await db.clubInvoice.findMany({
        where: { tenantId: "club", batch: "annual" },
        select: { reference: true, amountMinor: true },
      });
      expect(new Set(annual.map((p) => p.reference)).size).toBe(size);
      expect(annual.reduce((sum, p) => sum + p.amountMinor, 0)).toBe(
        size * 22000,
      );
      await queueRun(db, authorized, queued, fallback);
      await processNext(db, allow);
      const [replay] = await listRuns(db, authorized);
      expect(replay.issued).toBe(0);
      await processNext(db, async () => new Set<string>());
      const [stop] = await listRuns(db, authorized);
      await controlRun(db, authorized, stop.id, stop.version, "stop");
      expect(await processNext(db, allow)).toBe("idle");
    } finally {
      await db.$disconnect();
      await server.stop();
      await pg.close();
    }
  },
  process.env.SCE_TEST_LARGE_RUN === "1" ? 600000 : 60000,
);

it("prices on the birthday, rejects missing ages, ambiguous and unmatched teams", () => {
  const birth = new Date("2010-10-01");
  expect(ageOn(birth, "2026-09-30")).toBe(15);
  expect(ageOn(birth, "2026-10-01")).toBe(16);
  const rule = {
    name: "U16",
    amountMinor: 10000,
    discount: 2000,
    min: 0,
    max: 15,
    team: "t",
    category: "" as const,
  };
  const person = {
    ...debtor,
    key: "member:a",
    age: 15,
    teams: [{ id: "t", name: "Junioren" }],
  };
  const config = { automatic: true, extras: [] };
  expect(quote(person, terms, config, [rule], true).amountMinor).toBe(8000);
  expect(
    quote({ ...person, age: null }, terms, config, [rule], false).error,
  ).toMatch(/Geburt/);
  expect(quote(person, terms, config, [rule, rule], false).error).toMatch(
    /Mehrere/,
  );
  expect(
    quote({ ...person, teams: [] }, terms, config, [rule], false).error,
  ).toBe("Tarif fehlt");
  expect(
    quote(
      person,
      terms,
      {
        automatic: false,
        extras: [{ name: "T", quantity: 3, amountMinor: 101 }],
      },
      [],
      false,
    ).amountMinor,
  ).toBe(18303);
});

it("prices editable positions without duplicating the invoice title or trusting the supplied total", () => {
  const items = Array.from({ length: 5 }, (_, i) => ({
    name: "Beitrag " + i,
    quantity: 2,
    amountMinor: 500,
  }));
  const price = (extras: typeof items) =>
    quote(
      debtor,
      terms,
      { itemized: true, automatic: false, extras },
      [],
      false,
    );
  expect(price(items)).toMatchObject({
    amountMinor: 5000,
    lines: items,
    error: "",
  });
  expect(price(items.slice(1)).amountMinor).toBe(4000);
  expect(price([]).error).toBeTruthy();
  expect(price([...items, items[0]]).error).toBeTruthy();
});

it("selects all 800 beyond the page, preserves edits on overlap and removes filtered groups only", () => {
  const people = Array.from({ length: 800 }, (_, i) => ({
    ...debtor,
    key: "member:" + i,
    categories: [i % 2 ? "ACTIVE_MEMBER" : "PASSIVE_MEMBER"],
    teams: [{ id: String(i % 8), name: "Team" }],
  }));
  const edited = { ...people[0], city: "Muttenz", family: true };
  const all = changeGroup([edited], people, true);
  expect(all).toHaveLength(800);
  expect(all[0]).toBe(edited);
  const subset = people.filter((p) => matchesGroup(p, "ACTIVE_MEMBER", "3"));
  expect(subset).toHaveLength(100);
  const rest = changeGroup(all, subset, false);
  expect(rest).toHaveLength(700);
  expect(changeGroup(rest, subset, true)).toHaveLength(800);
  expect(changeGroup(rest, [people[0]], false)).toHaveLength(699);
  expect(all).toHaveLength(800);
});

it("charges one membership fee per person across multiple squads and blocks conflicting tariffs", () => {
  const rules = catalog.parse(
    ["Kinderfussball", "Junioren", "Senioren"].map((name, i) => ({
      name,
      amountMinor: (i + 1) * 10000,
      team: String(i),
      additionalTeams: [String(i) + "b"],
      category: "",
      min: null,
      max: null,
      discount: 0,
    })),
  );
  const price = (...ids: string[]) =>
    quote(
      {
        ...debtor,
        key: "member:test",
        teams: ids.map((id) => ({ id, name: id })),
      },
      { ...terms, title: "Mitgliederbeitrag" },
      { automatic: true, extras: [] },
      rules,
      false,
    );
  for (const [i, r] of rules.entries())
    expect(price(String(i), i + "b")).toEqual({
      error: "",
      amountMinor: r.amountMinor,
      lines: [{ name: r.name, amountMinor: r.amountMinor, quantity: 1 }],
    });
  expect(price("1b", "2").error).toContain("Mehrere");
  expect(price("x").error).toBe("Tarif fehlt");
});

it("copies catalogue prices into draft positions and respects the PDF limits", () => {
  const p = productList.parse([
    { category: "Trainingslager", name: "Sommerlager", amountMinor: 35000 },
  ])[0];
  const line = addProduct(
    [{ name: "", amountMinor: 0, quantity: 1 }],
    p,
    false,
  )!;
  p.amountMinor = 48000;
  expect(line).toEqual([
    { name: "Sommerlager", amountMinor: 35000, quantity: 1 },
  ]);
  expect(addProduct(Array(3).fill(line[0]), p, true)).toBeNull();
  expect(addProduct(Array(5).fill(line[0]), p, false)).toBeNull();
  expect(
    productList.safeParse([p, { ...p, name: "sommerlager " }]).success,
  ).toBe(false);
  expect(
    productList.safeParse([{ ...p, name: "Mitgliederbeitrag" }]).success,
  ).toBe(false);
  expect(productList.safeParse([{ ...p, amountMinor: 0 }]).success).toBe(false);
});
