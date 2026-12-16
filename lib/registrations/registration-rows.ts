import type { RegistrationListItem } from "./queries";

import type { WaitingListEntryItem } from "./waiting-list-queries";

type Rows<T> = T[] | {
  shared: Partial<T>;
  fields: (keyof T)[];
  values: (T[keyof T] | number)[][];
  references: (T[keyof T][] | null)[];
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
function packRows<T extends object>(rows: T[], repeated: (keyof T)[] = []): Rows<T> {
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
  // Only known, JSON-safe relations. Never index applicant text or arbitrary payloads.
  // Compare the complete projection so even two versions of one team stay distinct.
  const references: (T[Field][] | null)[] = fields.map(() => null);
  const values: (T[Field] | number)[][] = rows.map(row => fields.map(key => row[key]));
  fields.forEach((field, column) => {
    if (!repeated.includes(field)) return;
    const indexes = new Map<string, number>();
    const unique: T[Field][] = [];
    const codes: number[] = [];
    for (const row of rows) {
      const item = row[field];
      if (item === undefined) return;
      const key = JSON.stringify(item);
      let index = indexes.get(key);
      if (index === undefined) {
        index = unique.length;
        indexes.set(key, index);
        unique.push(item);
        if (unique.length > rows.length / 2) return;
      }
      codes.push(index);
    }
    references[column] = unique;
    codes.forEach((code, index) => { values[index][column] = code; });
  });
  return { shared, fields, values, references };
}

function unpackRows<T extends object>(data: Rows<T>): T[] {
  if (Array.isArray(data)) return data;
  const { shared, fields, values, references } = data;
  return values.map(row => ({
    ...shared,
    ...Object.fromEntries(fields.map((key, index) => {
      const reference = references[index];
      return [key, reference ? reference[row[index] as number] : row[index]];
    })),
  }) as T);
}

export const packRegistrations = (rows: RegistrationListItem[]) =>
  packRows(rows, ["tenant", "assignedToUser", "targetGroup", "duplicateIgnoredBy", "personMatch"]);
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
  return {
    entries: packRows(entries, ["teamSeason", "targetGroup", "orgUnit", "responsibleUser", "addedByUser", "resolvedByUser"]),
    registrations: packRows(registrations),
  };
}

export function unpackWaitingEntries(data: WaitingRows): WaitingListEntryItem[] {
  if (Array.isArray(data)) return data;
  const registrations = unpackRows(data.registrations);
  return unpackRows(data.entries).map((entry, index) => ({ ...entry, registration: registrations[index] }));
}
