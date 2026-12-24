import { colors, fallback, type Appearance } from "./theme";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { runSwissQrCompliance } from "@/lib/billing/swiss-qr-compliance/run-swiss-qr-compliance";
import { isQrIban } from "@/lib/billing/swiss-qr/swiss-iban";
import { generateQrrReference } from "@/lib/billing/swiss-qr/swiss-qrr";
import { generateScorReference } from "@/lib/billing/swiss-qr/swiss-scor";
import { createSwissQrBillData } from "@/lib/billing/swiss-qr-compliance/swiss-qr-bill-data";
import { validateSwissQrBillData } from "@/lib/billing/swiss-qr-compliance/validate-swiss-qr-bill";
import { serializeCanonicalSwissQrPayloadFromBillData } from "@/lib/billing/swiss-qr-compliance/serialize-canonical-swiss-qr-payload";
import { drawSwissPaymentSlipOnPage } from "@/lib/billing/invoice-pdf/render-swiss-payment-slip";
import { dateLabel, money, includedTax, type Snapshot } from "./model";

export async function renderClubInvoice(
  snapshot: Snapshot,
  tenantId: string,
  id: string,
  number: string,
  issued: string,
  appearance: Appearance = fallback,
  options: { preview?: boolean } = {},
) {
  const { issuer, debtor, terms } = snapshot;
  const qr = isQrIban(issuer.iban);
  const identity = {
    invoiceId: id,
    invoiceNumber: number,
    legalEntityId: tenantId,
  };
  const reference = qr
    ? generateQrrReference(identity)
    : generateScorReference(identity);
  const bill = createSwissQrBillData({
    account: { iban: issuer.iban, qrIban: qr ? issuer.iban : null },
    creditor: issuer,
    debtor,
    amount: { amountMinor: terms.amountMinor, currency: "CHF" },
    reference: { type: qr ? "QRR" : "SCOR", value: reference },
    additionalInformation: {
      unstructuredMessage: null,
      billingInformation: null,
    },
  });
  const issues = validateSwissQrBillData(bill);
  if (issues.length) throw new Error(issues[0].message);
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.276, 841.89]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  // Keep both structured addresses inside the narrower receipt column.
  for (const party of [issuer, debtor]) {
    for (const value of [
      party.name,
      [party.street, party.houseNumber].join(" ").trim(),
      party.postalCode + " " + party.city,
    ]) {
      if (normal.widthOfTextAtSize(value, 8) > 147)
        throw new Error("Adresse zu lang für den Empfangsschein.");
    }
  }
  const ink = rgb(0.09, 0.16, 0.24),
    palette = colors(issuer, appearance);
  const color = (hex: string) =>
    rgb(
      parseInt(hex.slice(1, 3), 16) / 255,
      parseInt(hex.slice(3, 5), 16) / 255,
      parseInt(hex.slice(5), 16) / 255,
    );
  const accent = color(palette.heading);
  function line(
    value: string,
    x: number,
    y: number,
    size: number,
    width: number,
    strong = false,
    color = ink,
  ) {
    const font = strong ? bold : normal;
    const fitted = Math.min(
      size,
      (width * size) / Math.max(1, font.widthOfTextAtSize(value, size)),
    );
    if (fitted < 8) throw new Error("Text für das Rechnungsfeld zu lang.");
    page.drawText(value, { x, y, font, size: fitted, color });
  }
  page.drawRectangle({
    x: 0,
    y: 735,
    width: 595.276,
    height: 107,
    color: color(palette.tint),
  });
  const x = appearance.logo ? 96 : 42;
  if (appearance.logo) {
    const crest = await pdf.embedPng(appearance.logo);
    const { width, height } = crest.scaleToFit(42, 46);
    page.drawImage(crest, {
      x: 63 - width / 2,
      y: 789 - height / 2,
      width,
      height,
    });
  }
  line(issuer.name, x, 795, 18, 425 - x, true);
  const street = [issuer.street, issuer.houseNumber].filter(Boolean).join(" ");
  const locality = [issuer.postalCode, issuer.city, issuer.countryCode].join(
    " ",
  );
  const address = street + " " + locality;
  const split = normal.widthOfTextAtSize(address, 10) > 425 - x;
  line(split ? street : address, x, 773, 10, 425 - x);
  if (split) line(locality, x, 760, 10, 425 - x);
  if (issuer.vatId) line(issuer.vatId, x, split ? 747 : 757, 9, 425 - x);
  line(options.preview ? "VORSCHAU" : "RECHNUNG", 446, 795, 13, 108, true, accent);
  line(options.preview ? "Keine Rechnungsnr." : number, 446, 773, 12, 110);
  line("Rechnungsdatum", 42, 692, 10, 180);
  line(dateLabel(issued), 42, 673, 12, 180, true);
  line("Zahlbar bis", 42, 646, 10, 180);
  line(dateLabel(terms.dueOn), 42, 627, 12, 180, true);
  line(debtor.name, 290, 692, 12, 265, true);
  line([debtor.street, debtor.houseNumber].join(" "), 290, 673, 11, 265);
  line(
    [debtor.postalCode, debtor.city, debtor.countryCode].join(" "),
    290,
    655,
    11,
    265,
  );
  line(terms.title, 42, 565, 18, 510, true);
  line(terms.service, 42, 540, 11, 510);
  page.drawLine({
    start: { x: 42, y: 517 },
    end: { x: 552, y: 517 },
    thickness: 0.8,
    color: color(palette.divider),
  });
  function amount(minor: number, y: number, size: number) {
    const value = money(minor);
    const width = bold.widthOfTextAtSize(value, size);
    line(value, 552 - width, y, size, width, true);
  }
  const offset = (snapshot.lines?.length ?? 0) * 18;
  snapshot.lines?.forEach((item, i) => {
    const y = 498 - i * 18;
    line(item.name, 42, y, 10, 245);
    line(item.quantity + " x " + money(item.amountMinor), 295, y, 9, 100);
    amount(item.amountMinor * item.quantity, y, 10);
  });
  line("Total", 42, 484 - offset, 15, 240, true);
  amount(terms.amountMinor, 484 - offset, 17);
  if (terms.rate !== "none")
    line(
      "Inkl. " +
        Number(terms.rate) / 10 +
        " % MWST   " +
        money(includedTax(terms)),
      42,
      460 - offset,
      10,
      400,
    );
  line(
    options.preview ? "Entwurf zur Prüfung - nicht zur Zahlung bestimmt." : "Bitte verwenden Sie den QR-Zahlteil und die angegebene Referenz.",
    42,
    345,
    10,
    510,
  );
  line("Vielen Dank für Ihre Unterstützung.", 42, 329, 10, 510);
  const spcPayload = serializeCanonicalSwissQrPayloadFromBillData(bill);
  if (options.preview) {
    // Validate the bill data above, but never embed a payable QR or reference in a draft.
    page.drawRectangle({x:42,y:50,width:510,height:236,color:rgb(0.97,0.97,0.97),borderWidth:1,borderColor:color(palette.divider)});
    line("VORSCHAU - NICHT ZAHLBAR", 60, 248, 16, 474, true, accent);
    line("QR-Zahlteil und Referenz werden erst nach Freigabe erstellt.", 60, 221, 10, 474);
    return {pdf:await pdf.save(),reference,spcPayload};
  }
  line("Vor der Einzahlung abzutrennen", 42, 309, 8, 260);
  await drawSwissPaymentSlipOnPage(pdf, page, 0, {
    spcPayload,
    creditorAccount: issuer.iban,
    issuer: {
      ...issuer,
      id,
      invoiceId: id,
      legalName: issuer.name,
      displayName: issuer.name,
      addressLine1: issuer.street,
      uid: null,
      currency: "CHF",
    },
    recipient: {
      ...debtor,
      id,
      invoiceId: id,
      companyOrName: debtor.name,
      invoiceEmail: debtor.email,
    },
    instruction: {
      id,
      invoiceId: id,
      billingBankAccountId: tenantId,
      paymentMethod: "BANK_TRANSFER_SWISS_QR",
      referenceType: bill.reference.type,
      reference,
      amountMinor: terms.amountMinor,
      currency: "CHF",
      creditorAccountMasked: "…" + issuer.iban.slice(-4),
      additionalInformation: null,
      createdAt: new Date(),
    },
  });
  const bytes = await pdf.save();
  const check = await runSwissQrCompliance(bill, {
    verifyQrArtifact: false,
    verifyPdfArtifact: true,
    pdfBytes: bytes,
  });
  if (!check.ok)
    throw new Error("PDF-QR-Code konnte nicht verifiziert werden.");
  return { pdf: bytes, reference, spcPayload };
}
