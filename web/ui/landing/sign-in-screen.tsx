"use client";

import { type JSX, useState } from "react";

import { afterSignIn } from "../../contract/return-path.ts";
import { LandingScreen } from "./landing.tsx";
import { DONE, OFFLINE, postForm } from "./post-form.ts";
import type { SignInCardProperties, SignInTrouble } from "./sign-in-card.tsx";

const PATH = "/auth/password";
const WRONG = 401;
const LOCKED = 429;
/**
One text for an unknown address and for a wrong password: the page does not tell which it is.
*/
const TEXTS: ReadonlyMap<number, string> = new Map([
  [WRONG, "Почта или пароль не подошли."],
  [LOCKED, "Слишком много попыток, попробуйте позже"],
]);

function emptyField(email: string, password: string): SignInTrouble | null {
  if (email.trim() === "") return { field: "email", text: "Введите почту." };
  return password === "" ? { field: "password", text: "Введите пароль." } : null;
}

export interface SignInScreenProperties extends Pick<
  SignInCardProperties,
  "people" | "hasCompanySignIn" | "from"
> {
  /**
  Why the sign-in through the company has brought the person back; null at an ordinary visit.
  */
  readonly companyProblem: string | null;
}

function useSignIn({ companyProblem, from }: SignInScreenProperties) {
  const [trouble, setTrouble] = useState<SignInTrouble | null>(
    companyProblem === null ? null : { field: "password", text: companyProblem },
  );
  const [isBusy, setBusy] = useState(false);
  const send = async (email: string, password: string): Promise<void> => {
    setBusy(true);
    const status = await postForm(PATH, { email, password });
    // A full visit, not a step inside the page: nothing of the visit before the sign-in stays in memory.
    if (status === DONE) {
      globalThis.location.assign(afterSignIn(from));
      return;
    }
    setTrouble({ field: "password", text: TEXTS.get(status) ?? OFFLINE });
    setBusy(false);
  };
  return { trouble, setTrouble, isBusy, send };
}

export function SignInScreen(properties: SignInScreenProperties): JSX.Element {
  const { people, hasCompanySignIn, from } = properties;
  const { trouble, setTrouble, isBusy, send } = useSignIn(properties);
  return (
    <LandingScreen
      people={people}
      hasCompanySignIn={hasCompanySignIn}
      from={from}
      trouble={trouble}
      isBusy={isBusy}
      onSubmit={(email, password) => {
        const empty = emptyField(email, password);
        setTrouble(empty);
        if (empty === null) void send(email, password);
      }}
      onEdit={() => {
        setTrouble(null);
      }}
    />
  );
}
