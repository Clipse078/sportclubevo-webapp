import type { RegistrationListItem } from "./queries";

type Field = keyof RegistrationListItem;
type PackedRegistrations = {
  shared: Partial<RegistrationListItem>;
  fields: Field[];
  values: RegistrationListItem[Field][][];
};

export type RegistrationRows = RegistrationListItem[] | PackedRegistrations;

/**
 * The two server pages use the same fixed Prisma projection for every row.
 * Send field names once and factor out shared scalar values on long lists.
 * Keep the full data available for immediate local search and drawer edits.
 * Nothing here is cached between requests.
 */
export function packRegistrations(rows: RegistrationListItem[]): RegistrationRows {
  if (rows.length <= 30) return rows;
  const first = rows[0];
  const keys = Object.keys(first) as Field[];
  if (rows.some(row => Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key)))) {
    return rows;
  }
  const shared: Partial<RegistrationListItem> = {};
  const fields: Field[] = [];
  for (const key of keys) {
    const value = first[key];
    if (rows.every(row => row[key] === value)) {
      Object.assign(shared, { [key]: value });
    } else {
      fields.push(key);
    }
  }
  return { shared, fields, values: rows.map(row => fields.map(key => row[key])) };
}

export function unpackRegistrations(data: RegistrationRows): RegistrationListItem[] {
  if (Array.isArray(data)) return data;
  const { shared, fields, values } = data;
  return values.map(row => ({
    ...shared,
    ...Object.fromEntries(fields.map((key, index) => [key, row[index]])),
  }) as RegistrationListItem);
}
