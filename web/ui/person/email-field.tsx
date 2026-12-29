import type { ChangeEvent, JSX } from "react";

import { ConfirmLine } from "../shell/confirm-line.tsx";

interface EmailProperties {
  readonly email: string;
  readonly isBusy: boolean;
  readonly onEmail: (email: string) => void;
}

interface OwnEmailProperties extends Omit<EmailProperties, "onEmail"> {
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
A slip in one's own address shuts the door behind oneself: the new one is read once more before the save.
*/
export function OwnEmailAsk({ email, ...answers }: OwnEmailProperties): JSX.Element {
  const address = email.trim();
  const question =
    address === ""
      ? "Вы убираете свою почту: войти с паролем больше не получится. Продолжить?"
      : `Теперь вы входите по почте ${address}. Адрес верный?`;
  return <ConfirmLine question={question} confirmLabel="Да, сохранить" {...answers} />;
}

/**
The address the person signs in by. The server checks it, so the refusal stands where all the others do.
*/
export function EmailField({ email, isBusy, onEmail }: EmailProperties): JSX.Element {
  return (
    <label>
      Почта
      <input
        className="ad-input"
        type="text"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        disabled={isBusy}
        onChange={({ currentTarget }: ChangeEvent<HTMLInputElement>) => {
          onEmail(currentTarget.value);
        }}
      />
    </label>
  );
}
