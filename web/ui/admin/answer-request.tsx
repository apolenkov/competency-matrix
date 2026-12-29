"use client";

import { type JSX, type SyntheticEvent, useState } from "react";

import type { SkillRequest } from "../../contract/result.ts";
import type { ScreenActions } from "./use-screen-actions.ts";

export interface AnswerRequestProperties {
  readonly reviewId: string;
  readonly request: SkillRequest;
  readonly control: ScreenActions;
}

interface AnswerFormProperties {
  readonly fieldId: string;
  readonly skillName: string;
  readonly reply: string;
  readonly disabled: boolean;
  readonly onReply: (reply: string) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
  readonly onDecline: () => void;
}

function AnswerActions({
  disabled,
  onDecline,
}: {
  readonly disabled: boolean;
  readonly onDecline: () => void;
}): JSX.Element {
  return (
    <span className="ad-actions">
      <button type="submit" className="btn p" disabled={disabled}>
        Принять
      </button>
      <button type="button" className="btn" disabled={disabled} onClick={onDecline}>
        Отклонить
      </button>
    </span>
  );
}

function AnswerForm(properties: AnswerFormProperties): JSX.Element {
  const { fieldId, skillName, reply, disabled, onReply, onSubmit, onDecline } = properties;
  return (
    <form className="an-answer" onSubmit={onSubmit}>
      <label className="ad-field" htmlFor={fieldId}>
        Ответ сотруднику: {skillName}
      </label>
      <textarea
        id={fieldId}
        className="ad-input"
        rows={2}
        value={reply}
        onChange={(event) => {
          onReply(event.target.value);
        }}
      />
      <AnswerActions disabled={disabled} onDecline={onDecline} />
    </form>
  );
}

interface SendAnswerProperties {
  readonly control: ScreenActions;
  readonly reviewId: string;
  readonly requestId: string;
  readonly isAccepted: boolean;
  readonly reply: string;
}

function didSendAnswer(properties: SendAnswerProperties): Promise<boolean> {
  const { control, reviewId, requestId, isAccepted, reply } = properties;
  return control.didAct((api) => api.answer.mutate({ reviewId, requestId, isAccepted, reply }));
}

function useAnswer(
  control: ScreenActions,
  reviewId: string,
  { requestId }: { readonly requestId: string },
): {
  readonly reply: string;
  readonly onReply: (reply: string) => void;
  readonly send: (isAccepted: boolean) => Promise<void>;
} {
  const [reply, setReply] = useState("");
  const send = async (isAccepted: boolean): Promise<void> => {
    const isDone = await didSendAnswer({
      control,
      reviewId,
      requestId,
      isAccepted,
      reply,
    });
    if (isDone) setReply("");
  };
  return { reply, onReply: setReply, send };
}

/**
Accepts the employee's request or declines it with words the server requires.
*/
export function AnswerRequest({
  reviewId,
  request,
  control,
}: AnswerRequestProperties): JSX.Element {
  const answer = useAnswer(control, reviewId, { requestId: request.id });
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void answer.send(true);
  };
  return (
    <AnswerForm
      fieldId={`reply-${request.id}`}
      skillName={request.name}
      reply={answer.reply}
      disabled={control.busy}
      onReply={answer.onReply}
      onSubmit={submit}
      onDecline={() => {
        void answer.send(false);
      }}
    />
  );
}
