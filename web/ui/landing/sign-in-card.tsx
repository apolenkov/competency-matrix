"use client";

import { type ChangeEvent, type JSX, type SyntheticEvent, useState } from "react";

import { withReturn } from "../../contract/return-path.ts";
import type { TrainingPerson } from "../../contract/sign-in.ts";
import { EmailField, GoButton, PasswordField, textIn } from "./fields.tsx";
import { useBroughtMail } from "./use-hash.ts";

/**
Where the company sign-in leads; the sign-in page owns that route.
*/
const COMPANY_PATH = "/auth/saml/login";
const EMAIL = "lc-email";
const PASSWORD = "lc-password";

/**
What went wrong with the last try and the field it stands under: one at a time.
*/
export interface SignInTrouble {
  readonly field: "email" | "password";
  readonly text: string;
}

export interface SignInCardProperties {
  /**
  The invented people of the training mode; empty in the work mode, and then the page has no list at all.
  */
  readonly people: readonly TrainingPerson[];
  readonly hasCompanySignIn: boolean;
  /**
  The page the person has asked for; the start page when they came by themselves.
  */
  readonly from: string;
  readonly trouble: SignInTrouble | null;
  readonly isBusy: boolean;
  readonly onSubmit: (email: string, password: string) => void;
  /**
  The person corrects a field: the words about the last try are out of date.
  */
  readonly onEdit: () => void;
}

interface TrainingListProperties {
  readonly people: readonly TrainingPerson[];
  readonly onPick: (person: TrainingPerson | null) => void;
}

/**
Training mode: the choice of an invented person fills both fields, the button is pressed as usual.
*/
function TrainingList({ people, onPick }: TrainingListProperties): JSX.Element {
  const pick = ({ currentTarget }: ChangeEvent<HTMLSelectElement>): void => {
    onPick(people.find(({ email }) => email === currentTarget.value) ?? null);
  };
  return (
    <label className="lc-train">
      Учебный вход, люди выдуманы
      <select defaultValue="" onChange={pick}>
        <option value="">Выберите человека</option>
        {people.map(({ email, caption }) => (
          <option key={email} value={email}>
            {caption}
          </option>
        ))}
      </select>
    </label>
  );
}

interface FieldsProperties extends Pick<SignInCardProperties, "trouble" | "isBusy" | "onEdit"> {
  readonly email: string;
  readonly password: string;
}

function Fields({ email, password, trouble, isBusy, onEdit }: FieldsProperties): JSX.Element {
  const errorOf = (field: SignInTrouble["field"]): string | undefined =>
    trouble?.field === field ? trouble.text : undefined;
  return (
    <>
      <EmailField
        id={EMAIL}
        initial={email}
        error={errorOf("email")}
        isBusy={isBusy}
        onEdit={onEdit}
      />
      <PasswordField
        id={PASSWORD}
        title="Пароль"
        autoComplete="current-password"
        initial={password}
        error={errorOf("password")}
        isBusy={isBusy}
        onEdit={onEdit}
      />
    </>
  );
}

/**
What the fields hold from the start. Whoever has just named a password brings their address along.
*/
function useFilled(onEdit: () => void) {
  const [chosen, setChosen] = useState<TrainingPerson | null>(null);
  const brought = useBroughtMail();
  const pick = (person: TrainingPerson | null): void => {
    setChosen(person);
    onEdit();
  };
  return { email: chosen?.email ?? brought, password: chosen?.password ?? "", pick };
}

function CompanyLink({ from }: Pick<SignInCardProperties, "from">): JSX.Element {
  return (
    <a className="btn lc-sso" href={withReturn(COMPANY_PATH, from)}>
      Войти через учётную запись компании
    </a>
  );
}

/**
The sign-in card of the first page: the place of an error stands from the start, so neither an error nor the
wait moves the fields. Enter inside a field presses the button.
*/
export function SignInCard(properties: SignInCardProperties): JSX.Element {
  const { people, hasCompanySignIn, from, trouble, isBusy, onSubmit, onEdit } = properties;
  const { email, password, pick } = useFilled(onEdit);
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!isBusy) onSubmit(textIn(form, EMAIL), textIn(form, PASSWORD));
  };
  return (
    <form className="lc-card" aria-labelledby="lc-title" noValidate onSubmit={submit}>
      <h2 id="lc-title">Вход</h2>
      {people.length > 0 && <TrainingList people={people} onPick={pick} />}
      {/* Another person means other fields: the new values stand in them from the start. */}
      <Fields
        key={email}
        email={email}
        password={password}
        trouble={trouble}
        isBusy={isBusy}
        onEdit={onEdit}
      />
      <GoButton isBusy={isBusy} word="Войти" waiting="Входим…" />
      {hasCompanySignIn && <CompanyLink from={from} />}
      <p className="lc-foot">Забыли пароль? Попросите у администратора новую ссылку.</p>
    </form>
  );
}
