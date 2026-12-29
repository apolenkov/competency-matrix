import type { ProductChanges } from "../../contract/product-edit.ts";
import { refuseIf } from "../refusal.ts";
import type { Book } from "./books.ts";
import type { Store } from "./database.ts";

export const product: Book = {
  title: "Продукты",
  rows: (store) =>
    store.product.findMany({ where: { deletedAt: null }, orderBy: { position: "asc" } }),
  add: async (store, { name }, position) => {
    await store.product.create({ data: { name, position } });
  },
  write: async (store, id, { name }) => {
    if (name !== undefined) await store.product.update({ where: { id }, data: { name } });
  },
  place: async (store, id, position) => {
    await store.product.update({ where: { id }, data: { position } });
  },
  setDeleted: async (store, id, deletedAt) => {
    await store.product.update({ where: { id }, data: { deletedAt } });
  },
  holders: async (store, { id }, only) => {
    const links = await store.personProduct.findMany({
      where: { productId: id, person: { ...only } },
      select: { personId: true },
    });
    return { people: links.map((link) => link.personId), others: [] };
  },
  // A product needs no replacement. The links survive deletion and become visible on restore.
  assign: () => Promise.resolve(),
};

export const LIVE_PRODUCTS = {
  where: { product: { deletedAt: null } },
  orderBy: { product: { position: "asc" } },
  select: { product: { select: { id: true, name: true } } },
} as const;

/**
The products marked in the card of the person; a deleted one is not among them.
*/
export async function productIdsOf(store: Store, personId: string): Promise<ReadonlySet<string>> {
  const links = await store.personProduct.findMany({
    where: { personId, ...LIVE_PRODUCTS.where },
    select: { productId: true },
  });
  return new Set(links.map(({ productId }) => productId));
}

interface Product {
  readonly id: string;
  readonly name: string;
}
interface Source {
  readonly id: string;
  readonly products: readonly { readonly product: Product }[];
}

function names(rows: readonly Product[]): string {
  return rows.map((row) => row.name).join(", ") || "—";
}

export async function changeProducts(
  store: Store,
  person: Source,
  selected: ProductChanges | undefined,
): Promise<string | null> {
  if (selected === undefined) return null;
  const before = person.products.map((link) => link.product);
  const prior = new Set(before.map((row) => row.id));
  const removals = new Set(selected.removed);
  refuseIf(
    selected.added.some((id) => removals.has(id)),
    "Выберите одно действие для продукта",
  );
  const requested = prior.difference(removals).union(new Set(selected.added));
  const live = await product.rows(store);
  const after = live.filter((row) => requested.has(row.id));
  refuseIf(after.length !== requested.size, "Такого продукта нет");
  const added = after.filter((row) => !prior.has(row.id));
  const removed = before.filter((row) => !requested.has(row.id));
  if (added.length + removed.length === 0) return null;
  const personId = person.id;
  await store.personProduct.deleteMany({
    where: { personId, productId: { in: removed.map((row) => row.id) } },
  });
  await store.personProduct.createMany({
    data: added.map((row) => ({ personId, productId: row.id })),
  });
  return `продукты «${names(before)}» → «${names(after)}»`;
}
