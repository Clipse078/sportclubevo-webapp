import { canRemind } from "./receivables";
import { z } from "zod";
import { validateChLiIbanShape } from "@/lib/billing/swiss-qr/swiss-iban";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[ -~À-ÿŒœŠšŸŽž–’]+$/);
export const address = z.object({
  name: text(48),
  street: text(38),
  houseNumber: text(8).or(z.literal("")),
  postalCode: text(10),
  city: text(30),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
});
const hex = z.string().regex(/^#[a-f0-9]{6}$/i);
export const issuerSchema = address.extend({
  bank: text(65).optional(),
  primary: hex.optional(),
  secondary: hex.optional(),
  iban: z
    .string()
    .max(36)
    .transform((value, ctx) => {
      try {
        return validateChLiIbanShape(value);
      } catch {
        ctx.addIssue({ code: "custom", message: "IBAN prüfen" });
        return z.NEVER;
      }
    }),
  vatId: z
    .string()
    .trim()
    .regex(/^(CHE-\d{3}\.\d{3}\.\d{3} (MWST|TVA|IVA))?$/),
});
// Read legacy accounts for correction only. New saves and issuance require issuerSchema.
export const storedIssuerSchema = issuerSchema.extend({ iban: z.string().max(36) });
export const debtorSchema = address.extend({
  key: z.string().regex(/^(member|sponsor|party):[\w-]+$|^manual$/),
  email: z.string().trim().email().max(254).or(z.literal("")),
});
export const termsSchema = z.object({
  batch: text(48),
  title: text(70),
  service: text(50),
  amountMinor: z.number().int().positive().max(99999999),
  rate: z.enum(["none", "81", "26", "38"]),
  dueOn: z.string().date(),
});
export type Issuer = z.infer<typeof issuerSchema>;
export type Debtor = z.infer<typeof debtorSchema>;
export type Contact = Debtor & {
  billingAddressSource?: "sponsor" | "register" | "missing";
  billingEmailSource?: "sponsor" | "register" | "contact" | "missing";
  billingLegacyAddress?: boolean;
  categories?: string[];
  relatedKeys?:string[];
  groupLabels?: string[];
  age?: number | null;
  teams?: { id: string; name: string }[];
  family?: boolean;
  imageUrl?: string | null;
};
/** Same identity for draft checks and issuance, including typed manual names. */
export function invoiceTarget(debtor: Pick<Debtor, "name" | "key">) {
  return debtor.key === "manual" ? "manual:" + debtor.name.trim().toLowerCase() : debtor.key;
}
export type Terms = z.infer<typeof termsSchema>;
export type Snapshot = {
  lines?: import("./pricing").Line[];
  issuer: Issuer;
  debtor: Debtor;
  terms: Terms;
};
export type Row = {
  memberKeys?:string[];
  service?:string;
  id: string;
  target: string;
  number: string;
  batch: string;
  status: string;
  amountMinor: number;
  dueOn: string;
  issuedOn: string;
  reference: string;
  name: string;
  email: string;
  title: string;
  sent: boolean;
  remindedOn: string | null;
  dispatch: string | null;
  events: { kind: string; detail: string; date: string }[];
};
export const money = (value: number) =>
  (value / 100).toLocaleString("de-CH", { style: "currency", currency: "CHF" });
export const dateLabel = (iso: string) => iso.split("-").reverse().join(".");
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(
    new Date(),
  );
export function rappen(input: string) {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  return match
    ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"))
    : 0;
}
export function includedTax(terms: Terms) {
  return terms.rate === "none"
    ? 0
    : Math.round(
        (terms.amountMinor * Number(terms.rate)) / (1000 + Number(terms.rate)),
      );
}
export function eligible(
  row: Pick<
    Row,
    "status" | "dispatch" | "sent" | "email" | "dueOn" | "remindedOn"
  >,
  action: string,
  day: string,
) {
  if (row.status !== "OPEN" || row.dispatch) return false;
  if (action === "paid" || action === "void") return true;
  if (!row.email) return false;
  if (action === "send") return !row.sent;
  return action === "remind" && canRemind(row, day);
}
export const labels = {
  send: "Versenden",
  remind: "Zahlungserinnerung",
  paid: "Zahlung erfassen",
  void: "Stornieren",
};
export type Operation = keyof typeof labels;
