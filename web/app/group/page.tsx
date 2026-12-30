import "./group.css";

import Link from "next/link";
import type { JSX } from "react";

import { leadTeam } from "../../server/person/lead-view.ts";
import { database } from "../../server/store/database.ts";
import { emptyTeamStep, otherLeadNote } from "../../ui/admin/model.ts";
import { Avatar } from "../../ui/avatar.tsx";
import { Band } from "../../ui/band.tsx";
import { Icon } from "../../ui/picker/icon.tsx";
import { navOf } from "../nav.ts";
import { requireViewer } from "../viewer.ts";

const NO_MARK = "без оценки";

function stateWord(ratedAt: string | null): string {
  return ratedAt === null ? NO_MARK : `оценка: ${ratedAt}`;
}

function PersonRow({
  reviewId,
  name,
  jobTitle,
  ratedAt,
  otherLead,
}: Awaited<ReturnType<typeof leadTeam>>[number]): JSX.Element {
  return (
    <Link className="li grp-row" href={`/group/${reviewId}/rating`}>
      <span className="person">
        <Avatar name={name} />
        <span>
          <b className="nm">{name}</b>
          {otherLead !== null && <span className="sub">{otherLeadNote(otherLead)}</span>}
        </span>
      </span>
      <span className="sub">{jobTitle}</span>
      <span className={`grp-mark${ratedAt === null ? " grp-wait" : ""}`}>{stateWord(ratedAt)}</span>
      <span className="grp-open" aria-hidden="true">
        <Icon shape="right" />
      </span>
    </Link>
  );
}

export default async function GroupPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const rows = await leadTeam(await database(), viewer);
  const step = emptyTeamStep();
  return (
    <>
      <Band nav={navOf(viewer, "group")} crumbs={[]} title="Моя команда" />
      <main id="main-content" className="wrap">
        <section className="card">
          {rows.map((row) => (
            <PersonRow key={row.personId} {...row} />
          ))}
          {rows.length === 0 && (
            <div className="pad grp-empty">
              <p className="sub">{step.note}</p>
              <Link className="btn p" href={step.href}>
                {step.label}
              </Link>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
