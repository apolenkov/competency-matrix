import { MAX_RATING } from "./unified-model.ts";

interface ProductPair {
  readonly id: string;
  readonly name: string;
  readonly lead: number | null;
}

// The caller supplies the visible reviewer mark, including an administrator's replacement.
export function seniorProducts(
  pairs: readonly ProductPair[],
  products: ReadonlySet<string>,
): string[] {
  return pairs
    .filter(({ id, lead }) => products.has(id) && lead === MAX_RATING)
    .map(({ name }) => name);
}
