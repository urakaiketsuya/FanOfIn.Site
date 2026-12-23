import { decodeCardLines, type DeckCardIndexEntry, type DeckCardIndexLine, type DeckSections } from "@gatcg/shared";

/** Apply population filters before decoding. Callers own the resulting sections. */
export function decodeDeckSections(entry: DeckCardIndexEntry, names: string[]) {
  return {
    main: decodeCardLines(entry.main, names),
    material: decodeCardLines(entry.material, names),
    sideboard: decodeCardLines(entry.sideboard, names),
  };
}

export function sectionQuantities(lines: DeckCardIndexLine[]): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const line of lines) quantities.set(line.name, line.quantity);
  return quantities;
}

export function sectionPresence(lines: ReturnType<typeof decodeDeckSections>): DeckSections {
  return {
    main: new Set(lines.main.map(line => line.name)),
    material: new Set(lines.material.map(line => line.name)),
    sideboard: new Set(lines.sideboard.map(line => line.name)),
  };
}
