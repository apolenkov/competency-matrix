import Link from "next/link";
import { type JSX, useEffect, useRef, useState } from "react";

import type { ListedRole, PeopleListRow as Row } from "../../contract/people.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import { analysisHref, formatPoints, personWord } from "../admin/model.ts";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { Avatar } from "../avatar.tsx";
import { RemoveAsk } from "../person/remove-ask.tsx";
import { Icon } from "../picker/icon.tsx";
import {
  emptyRole,
  groupsOf,
  moreRoles,
  notRated,
  notYet,
  phoneLine,
  reasonNote,
  type Selection,
} from "./grouping.ts";
import { RatingStates } from "./rating-states.tsx";
import { RowMenu } from "./row-menu.tsx";

function roleText(role: ListedRole, row: Row): string | JSX.Element {
  const waiting = row.assessed === false ? notRated(row) : "без уровня";
  const reason = role.reason ?? (role.level === null ? waiting : "");
  if (reason === "") return role.level ?? "";
  const note = reasonNote(reason);
  return (
    <>
      {role.level}
      <span className="sub">{role.level === null ? note : ` · ${note}`}</span>
    </>
  );
}

function Roles({
  row,
  isUnderRole,
}: {
  readonly row: Row;
  readonly isUnderRole: boolean;
}): JSX.Element {
  if (row.roles.length === 0 && row.assessed === null) return <span>—</span>;
  if (row.roles.length === 0) return <span className="sub">{emptyRole(row)}</span>;
  // The first role is the one on the person's sheet.
  const visible = isUnderRole ? row.roles : row.roles.slice(0, 1);
  const more = row.roles.length - visible.length;
  return (
    <span className="pl-roles">
      {visible.map((role) => {
        const shouldShowPoints = isUnderRole && role.points !== null;
        return (
          <span key={role.name}>
            {!isUnderRole && `${role.name} · `}
            {roleText(role, row)}
            {shouldShowPoints && ` · ${formatPoints(role.points)}`}
          </span>
        );
      })}
      {more > 0 && <span className="sub">{moreRoles(more)}</span>}
    </span>
  );
}

function Products({ row }: { readonly row: Row }): JSX.Element {
  return (
    <span className="pl-products">
      {row.products.length === 0
        ? "—"
        : row.products.map((item) => (
            <span className="tag i" key={item.id}>
              {item.name}
            </span>
          ))}
    </span>
  );
}

function growthText(role: ListedRole): string {
  if (role.points === null) return "Уровень пока не определён";
  const score = `Баллы — ${formatPoints(role.points)}`;
  if (role.reason !== null) return score;
  return role.nextLevel === null
    ? `${score} · это высший уровень`
    : `${score} · до уровня «${role.nextLevel}» осталось набрать ${formatPoints(role.missing ?? 0)}`;
}

const PERCENT = 100;
const SHOWN_SKILLS = 2;
function Skills({ skills }: { readonly skills: readonly string[] }): JSX.Element {
  const more = skills.slice(SHOWN_SKILLS);
  return (
    <div className="sub pl-skills">
      Что развивать — {skills.slice(0, SHOWN_SKILLS).join(", ")}
      {more.length > 0 && (
        <details>
          <summary>Ещё {more.length}</summary>
          {more.join(", ")}
        </details>
      )}
    </div>
  );
}
function Growth({ row }: { readonly row: Row }): JSX.Element {
  if (row.roles.length === 0) return <span className="sub">{emptyRole(row)}</span>;
  return (
    <>
      {row.roles.map((role) => (
        <div key={role.name} className="pl-growth">
          <b>
            {role.name} · {roleText(role, row)}
          </b>
          {role.points !== null && <span>{growthText(role)}</span>}
          {role.skills.length > 0 && <Skills skills={role.skills} />}
        </div>
      ))}
    </>
  );
}
const TOP_POINTS = 1000;

/**
One side of the rating: whose it is, the bar of its points, and the words where there are none yet.
*/
function Side(properties: {
  readonly title: string;
  readonly points: number | null;
  readonly wait: string;
}): JSX.Element {
  const { title, points, wait } = properties;
  const width = `${String(((points ?? 0) / TOP_POINTS) * PERCENT)}%`;
  return (
    <div className="pl-side">
      <span>{title}</span>
      <span className="pr">{points !== null && <b style={{ width }} />}</span>
      {points === null ? <span className="sub">{wait}</span> : <b>{formatPoints(points)}</b>}
    </div>
  );
}

function Sides({ row }: { readonly row: Row }): JSX.Element | null {
  const { sides, ratingMode } = row;
  if (sides === null) return null;
  const isByAdmin = ratingMode === RATING_MODE.withAdmin;
  const other = row.isLeadSent === true ? "есть" : notYet("нет", row);
  return (
    <div className="pl-sides">
      <Side
        title="Самооценка"
        points={sides.ownPoints}
        wait={sides.isOwnSent ? "заполнена" : notYet("не заполнена", row)}
      />
      <Side
        title={isByAdmin ? "Оценка администратора" : "Оценка лида"}
        points={sides.leadPoints}
        wait={sides.isAlone ? "не нужна" : other}
      />
    </div>
  );
}

function Detail({ row }: { readonly row: Row }): JSX.Element {
  return (
    <div className="pl-detail">
      <Sides row={row} />
      <Growth row={row} />
      <div className="pl-extra">
        <span>
          {row.team ?? "Без команды"} · {row.lead?.name ?? "без лида"}
        </span>
        <Products row={row} />
      </div>
      {row.reviewId !== null && (
        <div className="ad-actions">
          <Link className="btn" prefetch={false} href={analysisHref({ review: row.reviewId })}>
            Анализ
          </Link>
        </div>
      )}
    </div>
  );
}

interface Properties {
  readonly control: ScreenActions;
  readonly rows: readonly Row[];
  readonly view: Selection;
  readonly onChange: (update: Partial<Selection>) => void;
}

function Identity({
  row,
  isUnderRole,
}: {
  readonly row: Row;
  readonly isUnderRole: boolean;
}): JSX.Element {
  const now = phoneLine(row, isUnderRole);
  return (
    <span className="person">
      <Avatar name={row.name} />
      <span>
        <b className="nm">
          <Link className="pl-name" prefetch={false} href={`/admin/person/${row.personId}`}>
            {row.name}
          </Link>
        </b>
        <span className="sub">
          {[row.isAdmin && "Администратор", row.team, row.lead?.name].filter(Boolean).join(" · ") ||
            "Без команды"}
        </span>
        <span className={now.isWaiting ? "pl-now wait" : "pl-now"}>{now.text}</span>
      </span>
    </span>
  );
}
function useOpenButton(isOpen: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen || button.current === null) {
      return;
    }

    button.current.focus({ preventScroll: true });
    button.current.parentElement?.scrollIntoView({ block: "nearest" });
  }, [isOpen]);
  return button;
}

interface ArrowProperties {
  readonly name: string;
  readonly isOpen: boolean;
  readonly onPress: () => void;
}

/**
Unfolds the roles. Its press area is the whole line except the name and actions.
*/
function RolesArrow({ name, isOpen, onPress }: ArrowProperties): JSX.Element {
  const button = useOpenButton(isOpen);
  return (
    <button
      type="button"
      ref={button}
      className="pl-open"
      aria-label={`Роли: ${name}`}
      aria-expanded={isOpen}
      onClick={onPress}
    >
      <Icon shape="down" />
    </button>
  );
}

/**
The arrow of a row; a person out of the assessment has nothing to unfold.
*/
function Unfold({
  row,
  isOpen,
  onChange,
}: Pick<Properties, "onChange"> & {
  readonly row: Row;
  readonly isOpen: boolean;
}): JSX.Element | null {
  if (row.reviewId === null) return null;
  return (
    <RolesArrow
      name={row.name}
      isOpen={isOpen}
      onPress={() => {
        onChange({ group: "people", person: isOpen ? "" : row.personId });
      }}
    />
  );
}

type PersonProperties = Omit<Properties, "rows"> & { readonly row: Row };

function RowActions({
  row,
  isBusy,
  onAsk,
}: {
  readonly row: Row;
  readonly isBusy: boolean;
  readonly onAsk: () => void;
}): JSX.Element {
  return (
    <div className="pl-actions">
      <Link className="btn" prefetch={false} href={`/admin/person/${row.personId}`}>
        Изменить
      </Link>
      <button type="button" className="btn" disabled={isBusy} onClick={onAsk}>
        Удалить
      </button>
    </div>
  );
}

function Person({ row, view, onChange, control }: PersonProperties): JSX.Element {
  const [asking, setAsking] = useState(false);
  const ask = (): void => {
    setAsking(true);
  };
  const close = (): void => {
    setAsking(false);
  };
  const isOpen = view.group === "people" && view.person === row.personId;
  return (
    <div className={asking ? "pl-row ask-place" : "pl-row"} data-person={row.personId}>
      <div className="pl-line">
        <Identity row={row} isUnderRole={view.group === "roles"} />
        <Unfold row={row} isOpen={isOpen} onChange={onChange} />
        <Roles row={row} isUnderRole={view.group === "roles"} />
        <Products row={row} />
        <RatingStates row={row} />
        <RowActions row={row} isBusy={control.busy} onAsk={ask} />
        <RowMenu row={row} isBusy={control.busy} onAsk={ask} />
      </div>
      {asking && <RemoveAsk person={row} control={control} onCancel={close} onRemoved={close} />}
      {isOpen && row.reviewId !== null && <Detail row={row} />}
    </div>
  );
}

export function PeopleRows({ rows, ...properties }: Properties): JSX.Element {
  const { view } = properties;
  if (rows.length === 0) return <p className="card pl-empty">Нет людей по выбранным условиям.</p>;
  return (
    <>
      {groupsOf(rows, view.group).map((group) => (
        <section className="card pl-group" key={group.id}>
          {group.title && (
            <h2>
              {group.title}
              <span className="sub small">
                {group.rows.length} {personWord(group.rows.length)}
              </span>
            </h2>
          )}
          <div className="pl-line pl-labels">
            <span>Человек</span>
            <span>{view.group === "roles" ? "Уровень и баллы" : "Роли с уровнем"}</span>
            <span>Продукты</span>
            <span>Состояние</span>
          </div>
          {group.rows.map((row) => (
            <Person key={row.personId} row={row} {...properties} />
          ))}
        </section>
      ))}
    </>
  );
}
