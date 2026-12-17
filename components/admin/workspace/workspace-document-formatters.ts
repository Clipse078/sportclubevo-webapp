export function formatWorkspaceFileSize(
  sizeBytes: number,
): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`;
  }

  const units = ["KB", "MB", "GB", "TB"];
  let size = sizeBytes / 1024;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  const precision = size >= 10 ? 0 : 1;

  return `${size.toFixed(precision)} ${units[unitIndex]}`;
}

let mediumDate: Intl.DateTimeFormat | undefined;
let dateTime: Intl.DateTimeFormat | undefined;
let longDate: Intl.DateTimeFormat | undefined;

export function formatWorkspaceDate(
  value: Date | string,
): string {
  mediumDate ??= new Intl.DateTimeFormat("de-CH", {
    dateStyle: "medium",
  });
  return mediumDate.format(new Date(value));
}

export function formatWorkspaceDateTime(
  value: Date | string,
): string {
  dateTime ??= new Intl.DateTimeFormat("de-CH", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return dateTime.format(new Date(value));
}

export function formatWorkspaceDateLong(
  value: Date | string,
): string {
  longDate ??= new Intl.DateTimeFormat("de-CH", {
    dateStyle: "long",
  });
  return longDate.format(new Date(value));
}
