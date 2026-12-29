import { redirect } from "next/navigation";
import type { JSX } from "react";

import { returnPath } from "../../contract/return-path.ts";
import { landingPage } from "../../server/auth/landing-page.ts";
import type { SignInProblem } from "../../server/auth/saml.ts";
import { readSettings } from "../../server/settings.ts";
import { database } from "../../server/store/database.ts";
import { trainingPeople } from "../../server/training/accounts.ts";
import { SignInScreen } from "../../ui/landing/sign-in-screen.tsx";
import { viewer } from "../viewer.ts";

/**
What the sign-in through the company may bring back.
*/
const PROBLEMS: ReadonlyMap<unknown, string> = new Map<SignInProblem, string>([
  ["unknown", "Вас нет в списке. Попросите администратора добавить вас."],
  ["failed", "Вход не получился. Попробуйте ещё раз."],
]);

interface SignInPageProperties {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

export default async function SignInPage({
  searchParams,
}: SignInPageProperties): Promise<JSX.Element> {
  // Read before the settings: the page is built for each request.
  const signedIn = await viewer();
  const { problem: code, from } = await searchParams;
  if (signedIn !== null) redirect(await landingPage(await database(), signedIn, from));
  const { mode, saml } = readSettings();
  return (
    <SignInScreen
      people={await trainingPeople(await database(), mode)}
      hasCompanySignIn={saml !== undefined}
      companyProblem={PROBLEMS.get(code) ?? null}
      from={returnPath(from)}
    />
  );
}
