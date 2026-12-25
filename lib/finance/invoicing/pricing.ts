import { z } from "zod";
import type { Contact, Terms } from "./model";

export const kinds = {
  ACTIVE_MEMBER: "Aktivmitglied",
  PASSIVE_MEMBER: "Passivmitglied",
  HONORARY_MEMBER: "Ehrenmitglied",
  OTHER: "Andere",
};
const cents = z.number().int().min(1).max(99999999);
const name = z
  .string()
  .trim()
  .min(1)
  .max(44)
  .regex(/^[ -~À-ÿŒœŠšŸŽž–’]+$/);
const age = z.number().int().min(0).max(130).nullable();
export const familyDefaults=z.object({
  season:z.string().min(1).max(30),
  role:z.enum(["normal","count","discount"]),
  from:z.number().int().min(1).max(10),
  percent:z.number().int().min(0).max(100),
  later:z.number().int().min(0).max(100),
  fixed:z.number().int().min(0).max(99999999),
  cap:z.number().int().min(0).max(99999999)
});
const tariff = z
  .object({
    name,
    amountMinor: cents,
    familyDefaults:familyDefaults.optional(),
    discount: cents.or(z.literal(0)),
    category: z.enum([
      "",
      "ACTIVE_MEMBER",
      "PASSIVE_MEMBER",
      "HONORARY_MEMBER",
      "OTHER",
    ]),
    min: age,
    max: age,
    team: z.string().max(100),
    additionalTeams: z.array(z.string().min(1).max(100)).max(99).optional(),
  })
  .refine((t) => !t.additionalTeams?.length || Boolean(t.team))
  .refine((t) => t.discount < t.amountMinor && (t.min ?? 0) <= (t.max ?? 130));
export const catalog = tariff
  .array()
  .max(40)
  .refine(
    (ts) => new Set(ts.map((t) => t.name.toLowerCase())).size === ts.length,
  );
export type Tariff = z.infer<typeof tariff>;
export const extrasSchema = z
  .array(
    z.object({
      name,
      amountMinor: cents,
      quantity: z.number().int().min(1).max(999),
    }),
  )
  .max(5);
export type Extra = z.infer<typeof extrasSchema>[number];
export type Pricing = {
  itemized?: boolean;
  automatic: boolean;
  extras: Extra[];
};
export type Line = { name: string; amountMinor: number; quantity: number };
export const pricingSchema = z.object({
  automatic: z.boolean(),
  itemized: z.boolean().optional(),
  extras: extrasSchema,
  review: z
    .array(
      z.object({
        key: z.string(),
        family: z.boolean(),
        lines: z
          .array(
            z.object({
              name: z.string(),
              amountMinor: z.number().int(),
              quantity: z.number().int(),
            }),
          )
          .max(5),
      }),
    )
    .max(10),
});
export type Reviewed = z.infer<typeof pricingSchema>;
export function ageOn(birth: Date | null, day: string) {
  if (!birth) return null;
  const iso = birth.toISOString().slice(0, 10);
  if (iso > day) return null;
  return (
    +day.slice(0, 4) - +iso.slice(0, 4) - Number(day.slice(5) < iso.slice(5))
  );
}
export function quote(
  person: Contact,
  terms: Terms,
  options: Pricing,
  rules: Tariff[],
  family: boolean,
) {
  const lines: Line[] = [];
  const invalid = (error: string) => ({ error, lines, amountMinor: 0 });
  if (options.automatic) {
    if (!person.key.startsWith("member:"))
      return invalid("Nur Mitglieder im Tariflauf");
    const candidates = rules.filter(
      (t) =>
        (!t.category || person.categories?.includes(t.category)) &&
        (!t.team ||
          person.teams?.some(
            (team) =>
              team.id === t.team || t.additionalTeams?.includes(team.id),
          )),
    );
    if (
      person.age == null &&
      candidates.some((t) => t.min !== null || t.max !== null)
    )
      return invalid("Geburtsdatum fehlt");
    const matches = candidates.filter(
      (t) =>
        (t.min === null || person.age! >= t.min) &&
        (t.max === null || person.age! <= t.max),
    );
    if (matches.length !== 1)
      return invalid(
        matches.length ? "Mehrere Tarife passen" : "Kein passender Tarif",
      );
    const t = matches[0];
    lines.push({ name: t.name, amountMinor: t.amountMinor, quantity: 1 });
    if (family) {
      if (!t.discount) return invalid("Kein Familienrabatt hinterlegt");
      lines.push({
        name: "Familienrabatt",
        amountMinor: -t.discount,
        quantity: 1,
      });
    }
  } else if (!options.itemized)
    lines.push({
      name: terms.title,
      amountMinor: terms.amountMinor,
      quantity: 1,
    });
  if (options.automatic && options.itemized)
    return invalid("Tarifmodus prüfen");
  if (options.automatic && options.extras.length > 3)
    return invalid("Maximal drei Zusatzpositionen");
  lines.push(...options.extras);
  if (!lines.length || lines.length > 5)
    return invalid("Eine bis fünf Positionen erforderlich");
  const amountMinor = lines.reduce(
    (sum, l) => sum + l.amountMinor * l.quantity,
    0,
  );
  if (!cents.safeParse(amountMinor).success) return invalid("Betrag prüfen");
  return { lines, amountMinor, error: "" };
}

export const productCategories = [
  "Sponsoring",
  "Trainingslager",
  "Ausrüstung",
  "Vereinsleistungen",
  "Weitere",
] as const;
export const productList = z
  .array(
    z.object({ name, amountMinor: cents, category: z.enum(productCategories) }),
  )
  .max(200)
  .refine((rows) => {
    const names = rows.map((p) => p.name.toLowerCase().replace(/\s+/g, " "));
    return (
      !names.includes("mitgliederbeitrag") &&
      new Set(names).size === rows.length
    );
  });
export type Product = z.infer<typeof productList>[number];

export function addProduct(
  items: Extra[],
  product: Product,
  automatic: boolean,
): Extra[] | null {
  const row = {
    name: product.name,
    amountMinor: product.amountMinor,
    quantity: 1,
  };
  const blank = items.findIndex(
    (p) => !p.name.trim() && p.amountMinor === 0 && p.quantity === 1,
  );
  if (blank !== -1) return items.map((p, i) => (i === blank ? row : p));
  if (items.length >= (automatic ? 3 : 5)) return null;
  return [...items, row];
}
