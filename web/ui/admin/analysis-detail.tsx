"use client";

import { type JSX, useState } from "react";

import type { AdminRow, RatingsView } from "../../contract/admin.ts";
import type { PairedSkill, SkillRequest } from "../../contract/result.ts";
import { AnalysisFacts } from "./analysis-facts.tsx";
import { ScaleAxis, ScaleCell, type ScaleProperties, SeniorLine } from "./analysis-list.tsx";
import { AnalysisTalk } from "./analysis-talk.tsx";
import {
  agreementLine,
  canActInTalk,
  capitalize,
  DIFF_FILTERS,
  type DiffFilter,
  diffWords,
  formatPoints,
  type GradeCall,
  gradeCall,
  hasOpenAdminRequest,
  levelLine,
  type LevelZone,
  missingPointsNote,
  NOTHING_TO_COMPARE,
  otherLeadNote,
  type PairStats,
  pairStats,
  pointsPromise,
  type SkillTopic,
  type TalkAccess,
  topicGroups,
} from "./model.ts";
import { COMPARISON_ID, PairLink } from "./pair-link.tsx";
import { RoleScoresBlock } from "./role-reasons.tsx";
import type { ScreenActions } from "./use-screen-actions.ts";

const MARK_TOP = 3;
const PERCENT = 100;
const MARK_TICKS: readonly number[] = [0, 1, 2, MARK_TOP];
const SUB_SMALL = "sub small";
const LEAD_ASK = "Вопрос лиду";

/**
The share of one skill inside the role points, as the host puts it on the view.
*/
type Contribution = RatingsView["contributions"][number];

function markPct(mark: number): number {
  return (Math.max(0, Math.min(MARK_TOP, mark)) / MARK_TOP) * PERCENT;
}

type HeadProperties = Pick<AnalysisDetailProperties, "row" | "view" | "onDiff">;

function HeadBlock({ row, view, onDiff }: HeadProperties): JSX.Element {
  const reviewer = row.reviewer === null ? "" : ` · проверяет ${row.reviewer.name}`;
  const alone = row.isSelfOnly ? " · балл по самооценке, без лида" : "";
  return (
    <div className="al-dh">
      <div>
        <h2>{row.name}</h2>
        <p className="al-about">{`${row.roleName}${reviewer}${alone}`}</p>
        {row.otherLead !== null && <p className={SUB_SMALL}>{otherLeadNote(row.otherLead)}</p>}
      </div>
      {row.points !== null && (
        <div className="al-dscore">
          <b>{formatPoints(row.points)}</b>
          {view !== null && <PairLink skills={view.skills} onDiff={onDiff} />}
          <span>{levelLine(row.level ?? "", row.isPreliminary)}</span>
        </div>
      )}
    </div>
  );
}

function DetailScale({ row, zones, isClosed }: ScaleProperties): JSX.Element {
  return (
    <div className="al-dscale">
      <ScaleCell row={row} zones={zones} isClosed={isClosed} />
      <ScaleAxis zones={zones} own={row.level ?? row.gradeLevel} />
    </div>
  );
}

function CallBox({ row, call }: { readonly row: AdminRow; readonly call: GradeCall }): JSX.Element {
  const isMatch = row.verdict === "match";
  return (
    <div className={isMatch ? "al-call" : "al-call w"}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {isMatch ? (
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        ) : (
          <path d="M12 3.5 2.5 20h19zM12 10v4.5M12 17v.5" />
        )}
      </svg>
      <p>
        <b>{call.title}</b>
        <span>{call.proof}</span>
      </p>
    </div>
  );
}

function VerdictLine({ row, zones, isClosed }: ScaleProperties): JSX.Element | null {
  const call = gradeCall(row, zones, isClosed);
  if (call !== null) return <CallBox row={row} call={call} />;
  const line = agreementLine(row, isClosed);
  if (line !== "") {
    return (
      <p className="al-verdict-line">
        <b>{line}</b>
      </p>
    );
  }
  if (row.points !== null) return null;
  return (
    <p className="al-wait-line">
      <b>{capitalize(missingPointsNote(row))}.</b>
      {pointsPromise(isClosed)}
    </p>
  );
}

/**
What the scale says to a screen reader; a side that has no mark is named as missing.
*/
function trackLabel({ self, lead }: PairedSkill): string {
  return `сам ${self ?? "без оценки"}, лид ${lead ?? "без оценки"}`;
}

function TrackSpan({ self, lead }: { readonly self: number; readonly lead: number }): JSX.Element {
  const [low, high] = self <= lead ? [self, lead] : [lead, self];
  return <em style={{ left: `${markPct(low)}%`, width: `${markPct(high) - markPct(low)}%` }} />;
}

function MarkTrack({ skill }: { readonly skill: PairedSkill }): JSX.Element {
  const { self, lead } = skill;
  return (
    <span className="al-tk" role="img" aria-label={trackLabel(skill)}>
      {MARK_TICKS.map((tick) => (
        <i key={tick} style={{ left: `${markPct(tick)}%` }} />
      ))}
      {self !== null && lead !== null && <TrackSpan self={self} lead={lead} />}
      {self !== null && <b className="self" style={{ left: `${markPct(self)}%` }} />}
      {lead !== null && <b className="lead" style={{ left: `${markPct(lead)}%` }} />}
    </span>
  );
}

/**
The last words of the row: the difference, or whose mark is missing when there is nothing to compare.
*/
function rowWords(skill: PairedSkill): string {
  if (skill.self === null && skill.lead === null) return "нет оценок";
  if (skill.lead === null) return "нет оценки лида";
  return skill.self === null ? "нет самооценки" : diffWords(skill);
}

function Notes({ skill }: { readonly skill: PairedSkill }): JSX.Element | null {
  if (skill.selfNote === "" && skill.leadNote === "") return null;
  return (
    <>
      {skill.selfNote !== "" && (
        <span className={SUB_SMALL}>Заметка человека: {skill.selfNote}</span>
      )}
      {skill.leadNote !== "" && <span className={SUB_SMALL}>Заметка лида: {skill.leadNote}</span>}
    </>
  );
}

function AskButtons({
  busy,
  onClose,
}: {
  readonly busy: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  return (
    <span className="ad-actions">
      <button type="submit" className="btn p" disabled={busy}>
        Отправить
      </button>
      <button type="button" className="btn" disabled={busy} onClick={onClose}>
        Отмена
      </button>
    </span>
  );
}

interface AskFormProperties {
  readonly skill: PairedSkill;
  readonly reviewId: string;
  readonly reviewer: string;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly onClose: () => void;
  readonly control: ScreenActions;
}

function AskForm(properties: AskFormProperties): JSX.Element {
  const { skill, reviewId, reviewer, text, onText, onClose, control } = properties;
  const send = async (): Promise<void> => {
    const isAccepted = await control.didAct((api) =>
      api.requestCorrection.mutate({ reviewId, skillId: skill.id, reason: text }),
    );
    if (isAccepted) onClose();
  };
  return (
    <form
      className="al-ask"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p>
        {`${LEAD_ASK}: `}
        <b>{reviewer}</b>
      </p>
      <AskInput skill={skill} text={text} onText={onText} disabled={control.busy} />
      <AskButtons busy={control.busy} onClose={onClose} />
    </form>
  );
}

function AskInput({
  skill,
  text,
  onText,
  disabled,
}: {
  readonly skill: PairedSkill;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly disabled: boolean;
}): JSX.Element {
  return (
    <input
      className="ad-input"
      aria-label={`${LEAD_ASK} по навыку: ${skill.name}`}
      placeholder="Что уточнить?"
      value={text}
      disabled={disabled}
      onChange={(event) => {
        onText(event.target.value);
      }}
    />
  );
}

interface AskCellProperties {
  readonly skill: PairedSkill;
  readonly talkOpen: boolean;
  readonly requests: readonly SkillRequest[];
  readonly reviewId: string;
  readonly reviewer: string;
  readonly control: ScreenActions;
}

function AskOpen({
  skill,
  reviewer,
  busy,
  onOpen,
}: {
  readonly skill: PairedSkill;
  readonly reviewer: string;
  readonly busy: boolean;
  readonly onOpen: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="link"
      disabled={busy}
      aria-label={`${LEAD_ASK}: ${reviewer}, навык ${skill.name}`}
      onClick={onOpen}
    >
      Уточнить
    </button>
  );
}

function AskEditing({
  skill,
  reviewId,
  reviewer,
  control,
  onClose,
}: {
  readonly skill: PairedSkill;
  readonly reviewId: string;
  readonly reviewer: string;
  readonly control: ScreenActions;
  readonly onClose: () => void;
}): JSX.Element {
  const [text, setText] = useState("");
  return (
    <AskForm
      skill={skill}
      reviewId={reviewId}
      reviewer={reviewer}
      text={text}
      onText={setText}
      onClose={onClose}
      control={control}
    />
  );
}

function useToggle(): readonly [boolean, () => void, () => void] {
  const [open, setOpen] = useState(false);
  return [
    open,
    () => {
      setOpen(true);
    },
    () => {
      setOpen(false);
    },
  ] as const;
}

function AskToggle({
  skill,
  reviewId,
  reviewer,
  control,
}: {
  readonly skill: PairedSkill;
  readonly reviewId: string;
  readonly reviewer: string;
  readonly control: ScreenActions;
}): JSX.Element {
  const [open, show, hide] = useToggle();
  if (open) {
    return (
      <AskEditing
        skill={skill}
        reviewId={reviewId}
        reviewer={reviewer}
        control={control}
        onClose={hide}
      />
    );
  }
  return <AskOpen skill={skill} reviewer={reviewer} busy={control.busy} onOpen={show} />;
}

function AskSlot(properties: AskCellProperties): JSX.Element {
  const { skill, talkOpen, requests } = properties;
  if (hasOpenAdminRequest(requests, skill.id)) {
    return <span className="tag i">Просьба отправлена</span>;
  }
  return talkOpen ? <AskToggle {...properties} /> : <span />;
}

/**
The small line under the skill name: the share of the points and how far it is from the maximum.
*/
function ContributionNote({ contribution }: { readonly contribution: Contribution }): JSX.Element {
  const { points, missing } = contribution;
  return (
    <span className={SUB_SMALL}>
      {`Вклад ${formatPoints(points)} б. · до максимума ${formatPoints(missing)} б.`}
    </span>
  );
}

interface RowProperties extends AskCellProperties {
  readonly contribution: Contribution | undefined;
}

function DiffRow({ skill, contribution, ...rest }: RowProperties): JSX.Element {
  return (
    <div className="al-dr">
      <span className="al-drn">
        <b>{skill.name}</b>
        {contribution !== undefined && <ContributionNote contribution={contribution} />}
        <Notes skill={skill} />
      </span>
      <MarkTrack skill={skill} />
      <span className="al-drw">{rowWords(skill)}</span>
      <AskSlot skill={skill} {...rest} />
    </div>
  );
}

interface GroupProperties extends Omit<AskCellProperties, "skill"> {
  readonly topics: readonly SkillTopic[];
  readonly contributions: ReadonlyMap<string, Contribution>;
}

function DiffGroups({ topics, contributions, ...rest }: GroupProperties): JSX.Element {
  if (topics.length === 0) return <p className="an-blank sub">Расхождений нет.</p>;
  return (
    <>
      {topics.map((topic) => (
        <div className="al-topic" key={topic.topic}>
          <p className="al-topic-h">{topic.topic}</p>
          {topic.skills.map((skill) => (
            <DiffRow
              key={skill.id}
              skill={skill}
              contribution={contributions.get(skill.id)}
              {...rest}
            />
          ))}
        </div>
      ))}
    </>
  );
}

function KeyLine(): JSX.Element {
  return (
    <div className="al-key" aria-hidden="true">
      <span>
        <i className="k-ring" /> сам
      </span>
      <span>
        <i className="k-point" /> лид
      </span>
      <span>{`шкала от 0 до ${MARK_TOP}`}</span>
    </div>
  );
}

interface CompareFiltersProperties {
  readonly counts: Readonly<Record<DiffFilter, number>>;
  readonly filter: DiffFilter;
  readonly onFilter: (filter: DiffFilter) => void;
}

function CompareFilters({ counts, filter, onFilter }: CompareFiltersProperties): JSX.Element {
  return (
    <div className="al-seg al-compare-seg" role="group" aria-label="Какие расхождения показать">
      {DIFF_FILTERS.map(([value, title]) => (
        <button
          key={title}
          type="button"
          className="btn slim"
          aria-pressed={filter === value}
          onClick={() => {
            onFilter(value);
          }}
        >
          {title} <b>{counts[value]}</b>
        </button>
      ))}
    </div>
  );
}

interface ComparisonProperties {
  readonly row: AdminRow;
  readonly view: RatingsView;
  readonly talk: TalkAccess;
  readonly control: ScreenActions;
  readonly diff: DiffFilter;
  readonly onDiff: (filter: DiffFilter) => void;
}

function compareCounts(stats: PairStats, all: number): Readonly<Record<DiffFilter, number>> {
  const { compared, equal, selfAbove, leadAbove } = stats;
  return { diff: compared - equal, self: selfAbove, lead: leadAbove, all };
}

function Comparison(properties: ComparisonProperties): JSX.Element | null {
  const { row, view } = properties;
  const stats = pairStats(view.skills);
  const isEarly = row.isSelfOnly || row.stage === "filling" || row.stage === "waiting";
  if (isEarly && stats.compared === 0) return null;
  return (
    <>
      <h3 className="al-compare-h" id={COMPARISON_ID} tabIndex={-1}>
        Самооценка и оценка лида
      </h3>
      {stats.compared === 0 ? (
        <p className="an-blank sub">{NOTHING_TO_COMPARE}</p>
      ) : (
        <ComparedParts {...properties} stats={stats} />
      )}
    </>
  );
}

interface ComparedPartsProperties extends ComparisonProperties {
  readonly stats: PairStats;
}

/**
The body shown when there is something to compare: the summary line, the filter buttons,
the key and the groups of skills.
*/
function ComparedParts(properties: ComparedPartsProperties): JSX.Element {
  const { stats, view, diff, onDiff } = properties;
  return (
    <>
      <p>{`Совпало ${stats.equal} из ${stats.compared}`}</p>
      <CompareFilters
        counts={compareCounts(stats, view.skills.length)}
        filter={diff}
        onFilter={onDiff}
      />
      <KeyLine />
      <ComparedTopics
        {...properties}
        skills={view.skills}
        contributions={view.contributions}
        filter={diff}
      />
    </>
  );
}

interface TopicsProperties {
  readonly row: AdminRow;
  readonly skills: readonly PairedSkill[];
  readonly contributions: RatingsView["contributions"];
  readonly filter: DiffFilter;
  readonly talk: TalkAccess;
  readonly control: ScreenActions;
}

function ComparedTopics(properties: TopicsProperties): JSX.Element {
  const { row, skills, contributions, filter, talk, control } = properties;
  const byId = new Map<string, Contribution>(contributions.map((entry) => [entry.id, entry]));
  return (
    <DiffGroups
      topics={topicGroups(skills, filter)}
      contributions={byId}
      talkOpen={canActInTalk(talk)}
      requests={talk.kind === "open" ? talk.sheet.requests : []}
      reviewId={row.reviewId}
      reviewer={row.reviewer?.name ?? "лид"}
      control={control}
    />
  );
}

function ViewProblem({ text }: { readonly text: string }): JSX.Element | null {
  if (text === "") return null;
  return (
    <div className="ad-pad">
      <p className="say" role="alert">
        {text}
      </p>
    </div>
  );
}

export interface AnalysisDetailProperties {
  readonly isClosed: boolean;
  readonly row: AdminRow;
  readonly view: RatingsView | null;
  readonly viewProblem: string;
  readonly talk: TalkAccess;
  readonly control: ScreenActions;
  readonly zones: readonly LevelZone[];
  readonly diff: DiffFilter;
  readonly onDiff: (filter: DiffFilter) => void;
}

/**
Everything under the scale and the verdict line: the role points, the comparison, the tail of
facts and the talk. With no ratings to show, only the reason stays on the screen.
*/
function RatingsBody(properties: AnalysisDetailProperties): JSX.Element {
  const { row, view, viewProblem, talk, control } = properties;
  if (view === null) return <ViewProblem text={viewProblem} />;
  return (
    <>
      <RoleScoresBlock view={view} ownRole={row.roleName} pending={row.pendingReason} />
      <SeniorLine row={row} />
      <ViewProblem text={viewProblem} />
      <Comparison {...properties} view={view} />
      <div className="al-end">
        <AnalysisFacts row={row} />
      </div>
      <AnalysisTalk talk={talk} row={row} control={control} />
    </>
  );
}

/**
Both ratings of the chosen person in the new look: the grade against the skills on one scale,
the points of every role, the differences with the lead's rating and the talk for its host.
*/
export function AnalysisDetail(properties: AnalysisDetailProperties): JSX.Element {
  const { row, view, zones, isClosed, onDiff } = properties;
  return (
    <section className="al-det card" aria-label={`Анализ: ${row.name}`}>
      <HeadBlock row={row} view={view} onDiff={onDiff} />
      <DetailScale row={row} zones={zones} isClosed={isClosed} />
      <VerdictLine row={row} zones={zones} isClosed={isClosed} />
      <RatingsBody {...properties} />
    </section>
  );
}
