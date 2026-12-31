import "./summary.css";

import Link from "next/link";
import type { JSX } from "react";

import type { PeopleList, PeopleListRow } from "../../contract/people.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import { Avatar } from "../avatar.tsx";
import { byLead, countText } from "../people/grouping.ts";
import { Status } from "../people/status.tsx";
import { Icon } from "../picker/icon.tsx";
import { canRateNow, countedRows, memberWay, waitingFirst } from "./dashboard-model.ts";
import { PeriodControl } from "./period-control.tsx";
import { unratedPeople } from "./waiting-people.ts";

type Rows = PeopleList["rows"];
const WHOLE = 100;

function Progress({ rows }: { readonly rows: Rows }): JSX.Element | null {
  const counted = rows.filter((row) => row.assessed !== null);
  if (counted.length === 0) return null;
  const done = counted.filter((row) => row.assessed).length;
  const width = Math.round((done * WHOLE) / counted.length);
  return (
    <span
      className="pr"
      role="progressbar"
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={counted.length}
      aria-label={`Оценено ${String(done)} из ${String(counted.length)}`}
    >
      <b style={{ width: `${String(width)}%` }} />
    </span>
  );
}

function TeamState({ rows, own }: { readonly rows: Rows; readonly own: number }) {
  if (own > 0) return <span className="tag w">{`Ждут вашей оценки: ${String(own)}`}</span>;
  const isWaiting = rows.some((row) => row.assessed === false);
  if (isWaiting) return <span className="tag w">{countText(rows)}</span>;
  const hasRated = rows.some((row) => row.assessed === true);
  return hasRated ? <span className="tag">Все оценены</span> : null;
}

interface MemberProperties {
  readonly row: PeopleListRow;
  readonly viewerId: string;
}

function Member({ row, viewerId }: MemberProperties): JSX.Element {
  const { href, action } = memberWay(row, viewerId);
  return (
    <Link className="sum-member" prefetch={false} href={href} data-person={row.personId}>
      <span className="sum-name">{row.name}</span>
      {canRateNow(row, viewerId) ? <b className="sum-go now">{action}</b> : <Status row={row} />}
      <span className="sum-open" aria-hidden="true">
        <Icon shape="right" />
      </span>
    </Link>
  );
}

/**
The place of the lead's initials stays taken, so the heads of all cards stand on one line.
*/
function NoLead(): JSX.Element {
  return (
    <span className="sum-nolead" aria-hidden="true">
      —
    </span>
  );
}

function withoutLead(rows: Rows): string {
  const isSelfOnly = rows.every(
    (row) => row.ratingMode !== RATING_MODE.withAdmin && row.sides?.isAlone === true,
  );
  return isSelfOnly ? "Балл по самооценке" : "Оценка без лида";
}

interface TeamProperties {
  readonly title: string;
  readonly rows: Rows;
  /**
  The lead of these people; the viewer reads the own group as "you rate".
  */
  readonly leadId: string;
  readonly viewerId: string;
}

function Team({ title, rows, leadId, viewerId }: TeamProperties): JSX.Element {
  const teams = [...new Set(rows.flatMap((row) => row.team ?? []))];
  const isOwn = leadId === viewerId;
  const own = isOwn ? rows.filter((row) => canRateNow(row, viewerId)).length : 0;
  return (
    <article className="card pad sum-team">
      <div className="sum-head">
        {leadId === "" ? <NoLead /> : <Avatar name={title} />}
        <div>
          <h2>{isOwn ? "Вы оцениваете" : title}</h2>
          <span className="sub small">
            {leadId === "" ? withoutLead(rows) : teams.join(" · ") || "Без команды"}
          </span>
        </div>
        <TeamState rows={rows} own={own} />
      </div>
      <Progress rows={rows} />
      <div className="sum-members">
        {waitingFirst(rows, viewerId).map((row) => (
          <Member key={row.personId} row={row} viewerId={viewerId} />
        ))}
      </div>
    </article>
  );
}

interface Properties {
  readonly period: NonNullable<PeopleList["period"]>;
  readonly rows: Rows;
  readonly viewerId: string;
}

export function PeriodView({ rows: listed, period, viewerId }: Properties): JSX.Element {
  // Whoever is not assessed at all waits for nothing here: they stand in the list of people.
  const rows = countedRows(listed, viewerId).filter((row) => row.assessed !== null);
  const groups = byLead(rows);
  const waiting = unratedPeople(listed, viewerId).map((row) => row.name);
  return (
    <main id="main-content" className="wrap ad-page">
      <section className="card pad sum-total">
        <h2>{countText(rows)}</h2>
        <Progress rows={rows} />
      </section>
      <section className="sum-grid" aria-label="По лидам">
        {groups.map((group) => (
          <Team
            key={group.id}
            title={group.title}
            rows={group.rows}
            leadId={group.id}
            viewerId={viewerId}
          />
        ))}
      </section>
      <PeriodControl period={period} viewerId={viewerId} waiting={waiting} />
    </main>
  );
}
