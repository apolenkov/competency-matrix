"use client";

import type { JSX } from "react";

import type { AdminRow } from "../../contract/admin.ts";
import type { SkillRequest } from "../../contract/result.ts";
import { AnswerRequest } from "./answer-request.tsx";
import {
  canActInTalk,
  employeeRequests,
  isDealShown,
  requestStateText,
  type TalkAccess,
} from "./model.ts";
import type { ScreenActions } from "./use-screen-actions.ts";

function IssuedDeal({ agreement }: { readonly agreement: string }): JSX.Element {
  return (
    <div className="an-deal">
      <span className="tag">Итог выдан</span>
      {agreement !== "" && <span className="sub small">Договорились: {agreement}</span>}
    </div>
  );
}

interface RequestProperties {
  readonly reviewId: string;
  readonly canAnswer: boolean;
  readonly control: ScreenActions;
}

function RequestItem({
  reviewId,
  request,
  canAnswer,
  control,
}: RequestProperties & { readonly request: SkillRequest }): JSX.Element {
  return (
    <li className="an-req">
      <div className="an-req-h">
        <b>{request.name}</b>
        <span className="tag i">{requestStateText(request.state, !canAnswer)}</span>
      </div>
      {request.example !== "" && <p className="sub small">Пример из работы: {request.example}</p>}
      {request.reply !== "" && <p className="sub small">Ответ: {request.reply}</p>}
      {canAnswer && request.state === "asked" && (
        <AnswerRequest reviewId={reviewId} request={request} control={control} />
      )}
    </li>
  );
}

function RequestsSection({
  requests,
  ...rest
}: RequestProperties & { readonly requests: readonly SkillRequest[] }): JSX.Element | null {
  const own = employeeRequests(requests);
  if (own.length === 0) return null;
  return (
    <section className="an-reqs" aria-label="Просьбы сотрудника">
      <h3 className="an-reqs-h">Просьбы сотрудника</h3>
      <ul>
        {own.map((request) => (
          <RequestItem key={request.id} request={request} {...rest} />
        ))}
      </ul>
    </section>
  );
}

export interface AnalysisTalkProperties {
  readonly talk: TalkAccess;
  readonly row: AdminRow;
  readonly control: ScreenActions;
}

/**
Previously issued results and employee requests remain readable.
*/
export function AnalysisTalk({ talk, row, control }: AnalysisTalkProperties): JSX.Element | null {
  if (talk.kind === "unavailable") return null;
  const { sheet } = talk;
  return (
    <>
      {isDealShown(talk, row.stage) && <IssuedDeal agreement={sheet.agreement} />}
      <RequestsSection
        reviewId={row.reviewId}
        requests={sheet.requests}
        canAnswer={canActInTalk(talk)}
        control={control}
      />
    </>
  );
}
