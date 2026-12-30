"use client";

import "./landing.css";

import { type JSX, type SyntheticEvent, useEffect, useState } from "react";

import { SIGN_IN_PAGE, withReturn } from "../../contract/return-path.ts";
import {
  isPasswordLength,
  lengthOf,
  LONGEST_PASSWORD,
  mailFragment,
  SHORTEST_PASSWORD,
} from "../../contract/sign-in.ts";
import { GoButton, PasswordField, textIn } from "./fields.tsx";
import { LandingHead } from "./landing.tsx";
import { askForm, DONE, OFFLINE, postForm } from "./post-form.ts";
import { useHash } from "./use-hash.ts";

const PATH = "/auth/new-password";
const SAVED = 200;
const GONE = 410;
const PASSWORD = "lc-new-password";
const LENGTH = `От ${SHORTEST_PASSWORD} до ${LONGEST_PASSWORD} знаков`;

type Stage = "checking" | "open" | "gone" | "offline" | "saved";

function stageOf(status: number): Stage {
  if (status === DONE) return "open";
  return status === GONE ? "gone" : "offline";
}

interface FormProperties {
  readonly token: string;
  readonly onGone: () => void;
  /**
  Takes the address of the person, to sign in by it.
  */
  readonly onSaved: (mail: string) => void;
}

function useNewPassword({ token, onGone, onSaved }: FormProperties) {
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const send = async (password: string): Promise<void> => {
    if (!isPasswordLength(password)) {
      setError(`${LENGTH}, сейчас ${lengthOf(password)}.`);
      return;
    }
    setBusy(true);
    const { status, text } = await askForm(PATH, { token, password });
    setBusy(false);
    if (status === SAVED) onSaved(text);
    else if (status === GONE) onGone();
    else setError(OFFLINE);
  };
  return { error, setError, isBusy, send };
}

function PasswordForm(properties: FormProperties): JSX.Element {
  const { error, setError, isBusy, send } = useNewPassword(properties);
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!isBusy) void send(textIn(event.currentTarget, PASSWORD));
  };
  return (
    <form noValidate onSubmit={submit}>
      <p className="lc-note">{LENGTH}, других правил нет. Ссылка сработает один раз.</p>
      <PasswordField
        id={PASSWORD}
        title="Новый пароль"
        autoComplete="new-password"
        error={error}
        isBusy={isBusy}
        onEdit={() => {
          setError(undefined);
        }}
      />
      <GoButton isBusy={isBusy} word="Сохранить пароль" waiting="Сохраняем…" />
    </form>
  );
}

const NOTES: Readonly<Record<Exclude<Stage, "open">, string>> = {
  checking: "Проверяем ссылку…",
  gone: "Срок ссылки вышел или она уже использована. Попросите у администратора новую ссылку.",
  offline: "Нет связи с сервером. Обновите страницу.",
  saved: "Пароль сохранён. Войдите с почтой и новым паролем.",
};

interface LinkProperties {
  readonly token: string;
  readonly from: string;
}

/**
The address of the person stands after the #, so neither the server nor its logs meet it.
*/
function SignInLink({ mail, from }: { readonly mail: string; readonly from: string }): JSX.Element {
  const page = withReturn(SIGN_IN_PAGE, from);
  return (
    <a className="btn lc-main" href={`${page}${mailFragment(mail)}`}>
      Войти
    </a>
  );
}

/**
Asks at the start whether the link still works.
*/
function useStage(token: string) {
  const [stage, setStage] = useState<Stage>("checking");
  useEffect(() => {
    const check = async (): Promise<void> => {
      setStage(stageOf(await postForm(PATH, { token })));
    };
    void check();
  }, [token]);
  return { stage, setStage };
}

function LinkStage({ token, from }: LinkProperties): JSX.Element {
  const { stage, setStage } = useStage(token);
  const [mail, setMail] = useState("");
  if (stage === "open") {
    return (
      <PasswordForm
        token={token}
        onGone={() => {
          setStage("gone");
        }}
        onSaved={(saved) => {
          setMail(saved);
          setStage("saved");
        }}
      />
    );
  }
  return (
    <>
      <p className="lc-note" role="status">
        {NOTES[stage]}
      </p>
      {stage === "saved" && <SignInLink mail={mail} from={from} />}
    </>
  );
}

/**
The page of a one-time link: the person names a password that nobody else has seen.
*/
export function NewPasswordScreen({ from }: Pick<LinkProperties, "from">): JSX.Element {
  const token = useHash();
  return (
    <div className="land">
      <LandingHead />
      <main id="main-content" className="lc-wrap lc-alone">
        <section className="lc-card" aria-labelledby="lc-title">
          <h1 id="lc-title">Пароль для входа</h1>
          {token === null ? (
            <p className="lc-note">{NOTES.checking}</p>
          ) : (
            <LinkStage key={token} token={token} from={from} />
          )}
        </section>
      </main>
    </div>
  );
}
