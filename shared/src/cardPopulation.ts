import type { CardEdition } from "./api-types.js";

const counts = new Intl.NumberFormat("en-US");

export function populationLabels(edition: Pick<CardEdition, "circulations" | "circulationTemplates">): string[] {
  // A printing can override just one finish of a shared template.
  const labels: string[] = [];
  for (const kind of ["NONFOIL", "FOIL"] as const) {
    const record = edition.circulations?.find(row => row.kind === kind)
      ?? edition.circulationTemplates?.find(row => row.kind === kind);
    if (!record || record.population == null || !Number.isSafeInteger(record.population) || record.population < 0) continue;
    const precision = record.population_operator === "=" ? "exact"
      : record.population_operator === "≈" ? "estimated" : null;
    if (!precision) continue;
    labels.push(`${kind === "FOIL" ? "Foil" : "Nonfoil"} ${counts.format(record.population)} (${precision})`);
  }
  return labels;
}
