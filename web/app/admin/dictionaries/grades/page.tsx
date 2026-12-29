import type { JSX } from "react";

import { booksPage } from "../books.tsx";

export default function GradesPage(): Promise<JSX.Element> {
  return booksPage("grades");
}
