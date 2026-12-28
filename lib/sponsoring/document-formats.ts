export const documentCategories = [
  "Unterzeichneter Vertrag", "Nachtrag", "Offerte", "Rechnung", "Vereinbarung",
  "Präsentation", "Logo & Bildmaterial", "Korrespondenz", "Sonstiges",
];
export const formats: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  webp: "image/webp", txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};
export const acceptedFormats = Object.keys(formats).map(ext => "." + ext).join(",");
export function declaredFormat(file: File) {
  const ext = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  if (!Object.hasOwn(formats, ext)) return null;
  const mime = formats[ext];
  if (file.type && file.type !== "application/octet-stream" && file.type !== mime) return null;
  return mime;
}
