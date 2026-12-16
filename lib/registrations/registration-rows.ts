import type { RegistrationListItem } from "./queries";

import type { WaitingListEntryItem } from "./waiting-list-queries";

type Rows<T> = T[] | {
  shared: Partial<T>;
  fields: (keyof T)[];
  values: T[keyof T][][];
};

export type RegistrationRows = Rows<RegistrationListItem>;
type WaitingItem = Omit<WaitingListEntryItem, "registration">;
export type WaitingRows = WaitingListEntryItem[] | {
  entries: Rows<WaitingItem>;
  registrations: Rows<WaitingListEntryItem["registration"]>;
};

/**
 * Each registration view uses a fixed Prisma projection for its rows.
 * Send field names once and factor out shared scalar values on long lists.
 * Keep the full data available for immediate local search and drawer edits.
 * Nothing here is cached between requests.
 */
function packRows<T extends object>(rows: T[]): Rows<T> {
  type Field = keyof T;
  if (rows.length <= 30) return rows;
  const first = rows[0];
  const keys = Object.keys(first) as Field[];
  if (rows.some(row => Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key)))) {
    return rows;
  }
  const shared: Partial<T> = {};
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

function unpackRows<T extends object>(data: Rows<T>): T[] {
  if (Array.isArray(data)) return data;
  const { shared, fields, values } = data;
  return values.map(row => ({
    ...shared,
    ...Object.fromEntries(fields.map((key, index) => [key, row[index]])),
  }) as T);
}

export const packRegistrations = packRows<RegistrationListItem>;
export const unpackRegistrations = unpackRows<RegistrationListItem>;

// Keep registration fields separate from the waiting entry (both have id and status).
// Both columns retain their original row order, including multiple entries per person.
export function packWaitingEntries(rows: WaitingListEntryItem[]): WaitingRows {
  if (rows.length <= 30) return rows;
  const entries: WaitingItem[] = [];
  const registrations: WaitingListEntryItem["registration"][] = [];
  for (const { registration, ...entry } of rows) {
    entries.push(entry);
    registrations.push(registration);
  }
  return { entries: packRows(entries), registrations: packRows(registrations) };
}

export function unpackWaitingEntries(data: WaitingRows): WaitingListEntryItem[] {
  if (Array.isArray(data)) return data;
  const registrations = unpackRows(data.registrations);
  return unpackRows(data.entries).map((entry, index) => ({ ...entry, registration: registrations[index] }));
}
