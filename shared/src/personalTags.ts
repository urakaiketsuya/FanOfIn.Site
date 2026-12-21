export const PERSONAL_TAG_COLORS = ["green", "blue", "mauve", "peach", "yellow", "red", "pink", "teal", "sky", "lavender", "maroon", "rosewater"] as const;
export type TagColor = typeof PERSONAL_TAG_COLORS[number];
export type PersonalTagInput = { name: string; color: TagColor };
export type PersonalTag = PersonalTagInput & {
  id: string;
  cards: string[];
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
};
export type PersonalTagLibrary = { userId: string; tags: PersonalTag[] };
export function personalTagKey(name: string) {
  return name.normalize("NFKC").trim().toLowerCase();
}
