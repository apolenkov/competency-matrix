import type { JSX } from "react";

import { booksPage } from "../books.tsx";

export default function JobsPage(): Promise<JSX.Element> {
  return booksPage("jobs");
}
