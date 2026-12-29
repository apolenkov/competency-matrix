import { currentCatalog } from "../server/store/current-catalog.ts";

export function libraryCounts(): { needed: number; scored: number } {
  const { skills, roles } = currentCatalog();
  const role = roles.indexOf("Каталогизатор");
  const scored = skills.filter(({ weights }) => (weights[role] ?? 0) > 0).length;
  return { scored, needed: scored };
}
