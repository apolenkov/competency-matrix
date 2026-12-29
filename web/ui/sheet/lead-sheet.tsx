"use client";

import { type JSX, type ReactNode, useMemo, useState } from "react";

import type { Correction } from "../../contract/result.ts";
import type { LeadSheet, SheetActions } from "../../contract/sheet.ts";
import type { Nav } from "../band.tsx";
import { CorrectionList } from "./correction-list.tsx";
import { Foot, SentFoot } from "./foot.tsx";
import {
  isAnswered,
  isRoleSent,
  leadBarOf,
  leadFootOf,
  mainShareNote,
  mainSkillWord,
  roleProgress,
  skillWord,
} from "./model.ts";
import { SheetFrame } from "./sheet-frame.tsx";
import { type SheetState, useSheet } from "./use-sheet.ts";

export interface LeadSheetScreenProperties {
  readonly sheet: LeadSheet;
  readonly actions: SheetActions;
  readonly nav: Nav;
  readonly notice?: ReactNode;
  readonly correctionBusy: boolean;
  readonly onCorrect: (correction: Correction) => Promise<boolean>;
}

/**
The lead's way to rate the main skills first. It flows above the canvas and never stands in the
stuck head: the canvas starts right under the head.
*/
function MainFirst({
  state,
  mainShare,
}: {
  readonly state: SheetState;
  readonly mainShare: number;
}): JSX.Element | null {
  const count = state.items.filter((item) => item.main).length;
  const isSent = isRoleSent(state.items);
  // The button stays while its filter is on: otherwise there is no way to turn it off.
  if (count === 0 || (isSent && !state.view.onlyMain)) return null;
  return (
    <span className="main-first sub small">
      <button
        type="button"
        className="btn"
        aria-pressed={state.view.onlyMain}
        onClick={() => {
          state.toggleFilter("onlyMain");
        }}
      >
        {`Только ${String(count)} ${mainSkillWord(count)}`}
      </button>
      <span className="share">{mainShareNote(mainShare)}</span>
    </span>
  );
}

/**
Whose check the administrator steps into. It stands right under the name and scrolls away with the page.
*/
function InPlaceOf({ reviewer }: { readonly reviewer: string | null | undefined }) {
  if (reviewer === undefined) return null;
  return (
    <p className="in-place sub small">
      {reviewer === null ? (
        "Лид не назначен."
      ) : (
        <>
          Лид: <b>{reviewer}</b>
        </>
      )}
    </p>
  );
}

function UnderHead({ state, sheet }: Pick<FootSource, "state" | "sheet">): JSX.Element {
  return (
    <>
      <InPlaceOf reviewer={sheet.inPlaceOf} />
      <MainFirst state={state} mainShare={sheet.mainShare} />
    </>
  );
}

const NOTHING_SENT = { sentAt: null, lastSentAt: null };

interface Closing {
  readonly skills: LeadSheet["skills"];
  /**
  Opens the closed rows; null while there is nothing closed.
  */
  readonly open: (() => void) | null;
}

/**
What the administrator has sent in place of the lead stays closed until they ask to change it. The answer opens
that very sending: a saved draft or a lost connection leaves it open, and the next sending closes it again.
A sheet that comes with a draft is open already, even when the draft is undone.
*/
function useClosing(sheet: LeadSheet): Closing {
  const { sentAt, lastSentAt } = sheet.administrator ?? NOTHING_SENT;
  const [opened, setOpened] = useState(sentAt === null ? lastSentAt : null);
  // Clearing the newest marks leaves an older moment behind, and that is no new sending.
  const isClosed = sentAt !== null && (opened === null || sentAt > opened);
  const skills = useMemo(
    () => (isClosed ? sheet.skills.map((skill) => ({ ...skill, sent: true })) : sheet.skills),
    [sheet.skills, isClosed],
  );
  const open = (): void => {
    setOpened(lastSentAt);
  };
  return { skills, open: isClosed ? open : null };
}

interface FootSource {
  readonly state: SheetState;
  readonly actions: SheetActions;
  readonly sheet: LeadSheet;
  readonly open: Closing["open"];
}

/**
The bar after a sending: the lead calls the answers back, the administrator opens them for a change.
*/
function LeadSentFoot({
  sheet,
  open,
  recall,
}: Pick<FootSource, "sheet" | "open"> & { readonly recall: (() => void) | null }): JSX.Element {
  const { sent } = roleProgress(sheet.skills);
  const change = open === null ? null : { title: "Изменить", onPress: open };
  return (
    <SentFoot
      links={sheet.afterSend ?? []}
      text={
        sheet.inPlaceOf === undefined
          ? `Отправлено: ${String(sent)} ${skillWord(sent)}.`
          : "Отправлено."
      }
      back={recall === null ? change : { title: "Отозвать", onPress: recall }}
      sends={sheet.sends}
    />
  );
}

function isPending(state: SheetState, actions: SheetActions): boolean {
  return state.isWaiting || actions.saveState !== "saved";
}

function AfterSend({ state, actions, sheet, open }: FootSource): JSX.Element {
  if (isPending(state, actions))
    return <Foot state={state} actions={actions} sends={sheet.sends} right={null} />;
  const recall = leadBarOf(state.items, sheet).canRecall ? actions.onRecall : null;
  return <LeadSentFoot sheet={sheet} open={open} recall={recall} />;
}

/**
The lead's bar: the send waits until every main skill has an answer. A zero is a real answer,
so nothing here asks about blanks; the mass refusal stands on the heads of the canvas.
*/
function LeadFoot({ state, actions, sheet, open }: FootSource): JSX.Element {
  const foot = leadBarOf(state.items, sheet);
  const recall = foot.canRecall ? actions.onRecall : null;
  const isReopened = open === null && sheet.administrator !== undefined;
  if (!isReopened && foot.isSent)
    return <AfterSend state={state} actions={actions} sheet={sheet} open={open} />;
  return (
    <Foot
      state={state}
      actions={actions}
      sends={sheet.sends}
      right={
        <>
          {recall !== null && (
            <button type="button" className="btn slim" onClick={recall}>
              Отозвать
            </button>
          )}
          <LeadButtons state={state} actions={actions} ready={foot.ready} canSend={foot.canSend} />
        </>
      }
    />
  );
}

function LeadButtons({
  state,
  actions,
  ready,
  canSend,
}: {
  readonly state: SheetState;
  readonly actions: SheetActions;
  readonly ready: readonly string[];
  readonly canSend: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      className="btn p"
      disabled={!canSend}
      onClick={() => {
        state.editor.flushAll();
        actions.onSend(ready);
      }}
    >
      Отправить
    </button>
  );
}

/**
A sheet that has gone shows what has gone, as the employee's own does. The blank rows outside the
role come back when the lead takes the answers back.
*/
function shownToLead(skills: LeadSheet["skills"]): LeadSheet["skills"] {
  const isGone = leadFootOf(skills, false).isSent;
  return isGone
    ? skills.filter((skill) => skill.sent && (skill.cannotRate || isAnswered(skill)))
    : skills;
}

function Corrections({
  properties,
  state,
}: {
  readonly properties: LeadSheetScreenProperties;
  readonly state: SheetState;
}): JSX.Element {
  const { sheet, notice, correctionBusy, onCorrect, actions } = properties;
  return (
    <>
      {notice}
      <CorrectionList
        sheet={sheet}
        busy={correctionBusy || isPending(state, actions)}
        onCorrect={onCorrect}
      />
    </>
  );
}

function LeadContent(properties: LeadSheetScreenProperties): JSX.Element {
  const { sheet, actions } = properties;
  const { skills: received, open } = useClosing(sheet);
  const skills = useMemo(() => shownToLead(received), [received]);
  const state = useSheet({
    isLead: true,
    topicAbout: sheet.topicAbout,
    skills,
    actions,
    storageKey: `lead:${sheet.reviewId}`,
  });
  return (
    <SheetFrame
      state={state}
      nav={properties.nav}
      person={sheet.personName}
      fill={null}
      underHead={<UnderHead state={state} sheet={sheet} />}
      notice={<Corrections properties={properties} state={state} />}
      foot={<LeadFoot state={state} actions={actions} sheet={sheet} open={open} />}
    />
  );
}

/**
The screen where a lead rates an employee; it never shows the employee's self-rating.
*/
export function LeadSheetScreen(properties: LeadSheetScreenProperties): JSX.Element {
  return <LeadContent key={properties.sheet.reviewId} {...properties} />;
}
