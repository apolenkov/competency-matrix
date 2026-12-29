import type { LeadSkill } from "../../contract/sheet.ts";

const PRODUCTS = "Продукты";

/**
What one press over a head can reach: a topic answers with all its rows, the whole sheet with the
skills of the role alone.
*/
export function idsIn(
  items: readonly LeadSkill[],
  scope: "sheet" | "group" | "topic" | "hand",
  name: string | null,
): string[] {
  return items
    .filter((item) => !item.sent)
    .filter((item) => (scope === "topic" ? item.topic === name : !item.isOptional))
    .map((item) => item.id);
}

/**
The sections of the one canvas: the main topic of the role first, then its other topics, then those
the role does not ask for, the products last. Inside a rank the catalogue order stands.
*/
export function orderedTopics<T extends LeadSkill>(items: readonly T[]): [string, T[]][] {
  const primary = items.find((item) => item.isPrimary)?.topic;
  const rankOf = (name: string, rows: readonly T[]): number => {
    if (name === PRODUCTS) return RANK.products;
    if (rows.every((row) => row.isOptional)) return RANK.extra;
    return name === primary ? RANK.primary : RANK.role;
  };
  return [...Map.groupBy(items, (item) => item.topic)].toSorted(
    ([a, left], [b, right]) => rankOf(a, left) - rankOf(b, right),
  );
}

const RANK = { primary: 0, role: 1, extra: 2, products: 3 } as const;

/**
The skills the role asks for stand above the others of the same topic.
*/
export function compareRows(a: LeadSkill, b: LeadSkill): number {
  return Number(a.isOptional ?? false) - Number(b.isOptional ?? false);
}
