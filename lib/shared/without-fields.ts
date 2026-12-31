/** Make a shallow copy of an ordinary data record, preserving discriminated unions. */
type Remaining<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export function withoutFields<T extends object, K extends keyof T>(
  source: T, ...keys: K[]
): Remaining<T, K>;
export function withoutFields(source: object, ...keys: PropertyKey[]): object {
  const copy = { ...source };
  for (const key of keys) {
    if (!Reflect.deleteProperty(copy, key)) throw new TypeError("Cannot project record");
  }
  return copy;
}
