import type { JSX } from "react";

import { BooksLoading } from "../books-loading.tsx";

export default function GradesLoading(): JSX.Element {
  return <BooksLoading tab="grades" />;
}
