const colors = ["rose", "blue", "green", "sand", "purple", "orange"];

/** The spine of a category: the same text always gives the same colour, so nothing has to be stored. */
export function spineColor(category: string): string {
  const key = category.trim().normalize().toLocaleLowerCase("de");
  if (!key) return "neutral";
  // FNV-1a spreads the usual categories better than a simple multiply-and-add.
  let hash = 2166136261;
  for (const character of key) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619) >>> 0;
  return colors[hash % colors.length];
}
