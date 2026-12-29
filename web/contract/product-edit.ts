import type { PersonView } from "./person.ts";
export interface ProductChanges {
  readonly added: string[];
  readonly removed: string[];
}
export function productEdit(
  view: PersonView,
  selected: readonly string[],
): { productChanges: ProductChanges } {
  const initial = new Set(view.products.map((row) => row.id));
  const current = new Set(selected);
  return {
    productChanges: {
      added: [...current.difference(initial)],
      removed: [...initial.difference(current)],
    },
  };
}
