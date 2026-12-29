import type { JSX } from "react";

import { booksPage } from "./books.tsx";

export default async function ProductsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ show?: string }>;
}): Promise<JSX.Element> {
  const { show } = await searchParams;
  return booksPage("products", show === "deleted");
}
