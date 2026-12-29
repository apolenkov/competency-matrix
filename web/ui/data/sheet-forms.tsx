"use client";

import { type JSX, useState } from "react";

import type { PersonalSkill } from "../../contract/personal.ts";
import type { Correction } from "../../contract/result.ts";
import type { LeadSheet, SelfSheet, SheetActions } from "../../contract/sheet.ts";
import type { SheetRevision } from "../../contract/sheet-history.ts";
import { Problem as ActionProblem } from "../admin/problem.tsx";
import { useScreenActions } from "../admin/use-screen-actions.ts";
import type { Nav } from "../band.tsx";
import { LeadSheetScreen } from "../sheet/lead-sheet.tsx";
import { SelfSheetScreen } from "../sheet/self-sheet.tsx";
import { type Refusals, RefusalsContext } from "../sheet/use-drafts.ts";
import { HistoryPanel } from "./history-panel.tsx";
import { OwnSkillsBlock, useOwnSkills } from "./own-skills.tsx";
import { useSheetActions } from "./use-sheet-actions.ts";

function Problem({ text }: { readonly text: string }): JSX.Element {
  return <div role="alert">{text !== "" && <p className="say problem">{text}</p>}</div>;
}

interface FormProperties<Sheet> {
  readonly sheet: Sheet;
  readonly nav: Nav;
  /**
  The signed-in person the page was opened for.
  */
  readonly viewerId: string;
}

interface SelfFormProperties extends FormProperties<SelfSheet> {
  readonly revisions: readonly SheetRevision[];
  readonly expected: string;
  readonly ownSkills: readonly PersonalSkill[];
}

function SelfNotice({
  problem,
  restored,
}: {
  readonly problem: string;
  readonly restored: number;
}): JSX.Element {
  return (
    <>
      <Problem text={problem} />
      {restored > 0 && (
        <p role="status">Версия восстановлена. Предыдущий лист остался в истории.</p>
      )}
    </>
  );
}

export function SelfSheetForm(properties: SelfFormProperties): JSX.Element {
  const { sheet, nav, viewerId, ownSkills } = properties;
  const control = useSheetActions(sheet.reviewId, viewerId, properties.expected);
  const [restored, setRestored] = useState(0);
  const own = useOwnSkills(viewerId);
  const onRestored = (): void => {
    setRestored((n) => n + 1);
  };
  const { actions, takePrevious, problem, subscribeRefusals } = control;
  const history = { revisions: properties.revisions, control, onRestored };
  return (
    <RefusalsContext value={subscribeRefusals}>
      <SelfSheetScreen
        key={restored}
        sheet={sheet}
        nav={nav}
        actions={actions}
        onTakePrevious={takePrevious}
        notice={<SelfNotice problem={problem} restored={restored} />}
        below={(state) => (
          <>
            <HistoryPanel {...history} state={state} />
            <OwnSkillsBlock skills={ownSkills} own={own} />
          </>
        )}
      />
    </RefusalsContext>
  );
}

interface LeadHostProperties {
  /**
  The sheet and the person the page was opened for.
  */
  readonly form: FormProperties<LeadSheet>;
  readonly flush: () => Promise<boolean>;
  readonly actions: SheetActions;
  readonly problem: string;
  readonly subscribeRefusals: Refusals["subscribe"];
}

/**
The lead's sheet with the correction below it: both the drafts the server did not take and
the refusal of the correction say their words above the sheet.
*/
export function LeadSheetHost(properties: LeadHostProperties): JSX.Element {
  const { form, actions, problem, subscribeRefusals } = properties;
  const { sheet, nav, viewerId } = form;
  const correction = useScreenActions(viewerId);
  const didCorrect = async (input: Correction): Promise<boolean> => {
    return (await properties.flush())
      ? correction.didAct((api) => api.correct.mutate({ reviewId: sheet.reviewId, ...input }))
      : false;
  };
  return (
    <RefusalsContext value={subscribeRefusals}>
      <LeadSheetScreen
        sheet={sheet}
        nav={nav}
        actions={actions}
        correctionBusy={correction.busy}
        onCorrect={didCorrect}
        notice={
          <>
            <Problem text={problem} />
            <ActionProblem text={correction.problem} />
          </>
        }
      />
    </RefusalsContext>
  );
}

export function LeadSheetForm({ sheet, nav, viewerId }: FormProperties<LeadSheet>): JSX.Element {
  const control = useSheetActions(sheet.reviewId, viewerId);
  return <LeadSheetHost form={{ sheet, nav, viewerId }} {...control} />;
}
