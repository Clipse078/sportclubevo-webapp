const zurichDate = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric",
});

export function rosterEffectiveDate() {
  return zurichDate.format(new Date());
}
