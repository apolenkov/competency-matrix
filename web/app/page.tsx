import { redirect } from "next/navigation";

import { startPage } from "../server/auth/landing-page.ts";
import { requireViewer } from "./viewer.ts";

export default async function StartPage(): Promise<never> {
  redirect(startPage(await requireViewer()));
}
