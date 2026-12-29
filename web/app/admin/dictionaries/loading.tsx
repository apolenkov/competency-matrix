import type { JSX } from "react";

import { BooksLoading } from "./books-loading.tsx";

export default function DictionariesLoading(): JSX.Element {
  return <BooksLoading tab="products" />;
}
