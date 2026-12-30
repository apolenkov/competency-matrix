"use client";

import "../admin/teams.css";
import "./person.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type JSX, useState } from "react";

import type { PersonView, RateAs } from "../../contract/person.ts";
import type { PersonCard } from "../../contract/person.ts";
import type { PersonEdit } from "../../contract/person.ts";
import { Problem } from "../admin/problem.tsx";
import {
  type AnsweredActions,
  type ScreenActions,
  useScreenActions,
} from "../admin/use-screen-actions.ts";
import { Band, type Nav } from "../band.tsx";
import { rateHref } from "../rate-href.ts";
import { ActionIcon } from "../shell/action-icon.tsx";
import { sendCard, type Sent } from "./card-save.ts";
import { EditForm, type EditProperties, type ReviewerChoice } from "./edit-form.tsx";
import { LeaveAsk } from "./leave-ask.tsx";
import { RemoveAsk, type RemoveProperties } from "./remove-ask.tsx";
import { SignInLinkCard, useSignInLink } from "./sign-in-link.tsx";

type Mode = "edit" | "remove";

interface AskProperties {
  readonly card: PersonCard;
  readonly viewerId: string;
  readonly control: ScreenActions;
  /**
  The rights go by requests of their own, so their refusal never stands over the save of the card.
  */
  readonly rightsControl: AnsweredActions;
  readonly onDone: () => void;
  readonly onDirty: EditProperties["onDirty"];
}

interface ToolProperties {
  readonly card: PersonCard;
  readonly rateAs: RateAs | null;
  readonly isWorking: boolean;
  readonly isBusy: boolean;
  readonly onOpen: (mode: Mode) => void;
  readonly onLink: () => void;
}

const PEOPLE = "/admin/people";

function Ways({ view }: { readonly view: PersonView }): JSX.Element {
  return (
    <>
      <Link className="btn pf-back" href={PEOPLE}>
        ← Все люди
      </Link>
      {view.reviewId !== null && (
        <Link className="btn" href={`/admin/analysis?review=${encodeURIComponent(view.reviewId)}`}>
          Анализ
        </Link>
      )}
    </>
  );
}

function LinkButton({ isBusy, onLink }: Pick<ToolProperties, "isBusy" | "onLink">): JSX.Element {
  return (
    <button type="button" className="btn" disabled={isBusy} onClick={onLink}>
      Ссылка для входа
    </button>
  );
}

function RateLink({
  view,
  rateAs,
}: {
  readonly view: PersonView;
  readonly rateAs: RateAs;
}): JSX.Element {
  return (
    <Link className="btn p" href={rateHref(view.personId, rateAs)}>
      Оценить
    </Link>
  );
}

/**
The tools of the card. The rating button shows only where the rating page opens: the server
refuses one's own card, a person without a check in the open period and an issued result, and the
card would only walk into that refusal.
*/
function Tools(properties: ToolProperties): JSX.Element {
  const { card, rateAs, isWorking, isBusy, onOpen, onLink } = properties;
  return (
    <div className="tm-tools pf-tools">
      <Ways view={card.view} />
      {rateAs !== null && <RateLink view={card.view} rateAs={rateAs} />}
      {isWorking && <LinkButton isBusy={isBusy} onLink={onLink} />}
      <ActionIcon
        icon="out"
        label="Убрать из матрицы"
        isCaptioned
        isBusy={isBusy}
        onClick={() => {
          onOpen("remove");
        }}
      />
    </div>
  );
}

/**
The choice of who checks in the open period, saved with the card and not before it. The rated
person and the viewer stay out of the list: the server would only refuse them, while the reviewer
of today stays visible even when the move to another one is refused.
*/
function reviewerChoiceOf(card: PersonCard, viewerId: string): ReviewerChoice | undefined {
  const { view } = card;
  if (view.reviewId === null) return undefined;
  return {
    people: card.options.reviewers.filter(
      ({ id }) => id !== view.personId && (id === view.reviewerId || id !== viewerId),
    ),
  };
}

interface Take {
  readonly control: ScreenActions;
  readonly view: PersonView;
  readonly edit: PersonEdit;
  readonly reviewerId: string;
  readonly pending: string | undefined;
}

/**
Two requests stand behind one save: first the card, then the reviewer. A refusal of either one
stays visible on the spot. An unchanged form can repeat just the reviewer request.
*/
function takeCardAndReviewer({ control, view, edit, reviewerId, pending }: Take): Promise<Sent> {
  const reviewId = view.reviewId;
  const isKept =
    reviewId === null || (pending === undefined && reviewerId === (view.reviewerId ?? ""));
  return sendCard(control.didAct, {
    pending,
    saveCard: (api) => api.savePerson.mutate(edit),
    choose: isKept
      ? null
      : (api, reviewerWas) => api.assignReviewer.mutate({ reviewId, reviewerId, reviewerWas }),
  });
}

function rightsSetter(
  { refusalOf }: AnsweredActions,
  personId: string,
): EditProperties["onRights"] {
  return (isAdmin, changesSeen) =>
    refusalOf((api) => api.setAdmin.mutate({ personId, isAdmin, changesSeen }));
}

function SaveAsk(properties: AskProperties): JSX.Element {
  const { card, viewerId, control, rightsControl, onDone, onDirty } = properties;
  const { view } = card;
  const reviewer = reviewerChoiceOf(card, viewerId);
  const save: EditProperties["onSave"] = async (edit, reviewerId, pending) => {
    const request = { control, view, edit, reviewerId, pending };
    const { isDone, reviewerWas } = await takeCardAndReviewer(request);
    if (isDone) onDone();
    return reviewerWas;
  };
  return (
    <>
      <Problem text={control.problem} />
      <EditForm
        view={view}
        options={card.options}
        isOwn={view.personId === viewerId}
        isLeadLocked={card.leadsTeam !== null}
        isBusy={control.busy}
        reviewer={reviewer}
        onSave={save}
        onRights={rightsSetter(rightsControl, view.personId)}
        onCancel={onDone}
        onDirty={onDirty}
      />
    </>
  );
}

export interface CardScreenProperties {
  readonly card: PersonCard;
  readonly nav: Nav;
  readonly viewerId: string;
  /**
  The sheet the server lets this viewer rate the person on; the offer hides without it.
  */
  readonly rateAs: RateAs | null;
  /**
  Whether the person may sign in at all; without it there is no link to give.
  */
  readonly isWorking: boolean;
}

/**
What is open on the card: another step takes the shown link away.
*/
function useCardSteps(control: ScreenActions, personId: string) {
  const [mode, setMode] = useState<Mode>("edit");
  const link = useSignInLink(control, personId);
  const open = (next: Mode): void => {
    link.close();
    setMode(next);
  };
  const close = (): void => {
    setMode("edit");
  };
  return { mode, link, open, close };
}

/**
The whole card waits while either of the two kinds of requests runs.
*/
function useControls(viewerId: string): Pick<AskProperties, "control" | "rightsControl"> {
  const actions = useScreenActions(viewerId);
  const rightsControl = useScreenActions(viewerId);
  return { control: { ...actions, busy: actions.busy || rightsControl.busy }, rightsControl };
}

function CardBand({ name, nav }: { readonly name: string; readonly nav: Nav }): JSX.Element {
  return <Band nav={nav} crumbs={[]} title={name} />;
}

function RemoveCard({
  view: { personId, name, rights },
  ...ask
}: Omit<RemoveProperties, "person"> & { readonly view: PersonView }): JSX.Element {
  return <RemoveAsk {...ask} person={{ personId, name, isAdmin: rights?.isAdmin === true }} />;
}

/**
The one screen of a person for the administrator: the ways to rate, compare, give a link and remove
above the fields themselves. The steps of the person stand in the journal, not here.
*/
export function CardScreen(properties: CardScreenProperties): JSX.Element {
  const { card, nav, viewerId } = properties;
  const { view } = card;
  const router = useRouter();
  const showList = (): void => {
    router.push(PEOPLE);
  };
  const controls = useControls(viewerId);
  const { control } = controls;
  const { mode, link, open, close } = useCardSteps(control, view.personId);
  const [isDirty, setDirty] = useState(false);
  const ask = { card, viewerId, ...controls, onDone: showList, onDirty: setDirty };
  return (
    <>
      <CardBand name={view.name} nav={nav} />
      <main id="main-content" className="wrap ad-page">
        <div className="ask-place">
          <Tools {...properties} isBusy={control.busy} onOpen={open} onLink={link.ask} />
          {mode === "remove" && (
            <RemoveCard view={view} control={control} onCancel={close} onRemoved={showList} />
          )}
          <LeaveAsk isDirty={isDirty} />
        </div>
        {mode === "remove" && <Problem text={control.problem} />}
        <SignInLinkCard link={link} problem={control.problem} />
        <SaveAsk {...ask} />
      </main>
    </>
  );
}
