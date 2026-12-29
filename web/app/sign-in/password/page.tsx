import type { JSX } from "react";

import { returnPath } from "../../../contract/return-path.ts";
import { NewPasswordScreen } from "../../../ui/landing/new-password.tsx";

interface NewPasswordPageProperties {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

/**
The server never learns the token: it stands after the # and is read by the screen.
*/
export default async function NewPasswordPage({
  searchParams,
}: NewPasswordPageProperties): Promise<JSX.Element> {
  const { from } = await searchParams;
  return <NewPasswordScreen from={returnPath(from)} />;
}
