// Keep this shared network check independent of the navigation model.
export function allowRoutePrefetch() {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  return !connection?.saveData && !connection?.effectiveType?.includes("2g");
}
