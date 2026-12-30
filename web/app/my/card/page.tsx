import "../../../ui/admin/admin.css";
import "./own-card.css";

import type { JSX } from "react";

import { myCard } from "../../../server/person/my-card.ts";
import { database } from "../../../server/store/database.ts";
import { Band } from "../../../ui/band.tsx";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

interface Fact {
  readonly title: string;
  readonly value: string | JSX.Element;
}

type Card = Awaited<ReturnType<typeof myCard>>;
const NBSP = "\u{A0}";
const NO_TEAM = "Без команды";
const NO_LEAD = "Проверяющий не назначен";

function MailAddress({ value }: { readonly value: string }): JSX.Element {
  const boundary = value.indexOf("@") + 1;
  if (boundary === 0) return <>{value}</>;
  return (
    <>
      <span className="own-card-email-part">{value.slice(0, boundary)}</span>
      <span className="own-card-email-part">{value.slice(boundary)}</span>
    </>
  );
}

function factsOf(card: Card): readonly Fact[] {
  return [
    { title: "Почта", value: <MailAddress value={card.email ?? "—"} /> },
    { title: "Команда", value: card.team ?? NO_TEAM },
    { title: "Проверяющий", value: card.lead ?? NO_LEAD },
  ];
}

function Identity({ card }: { readonly card: Card }): JSX.Element {
  return (
    <header>
      <h2 className="own-card-name" id="own-card-name">
        {card.name}
      </h2>
      <p className="own-card-position sub">
        {card.jobTitle !== null && (
          <>
            <span>{card.jobTitle}</span>
            {NBSP}
            <span>·</span>{" "}
          </>
        )}
        <span className="own-card-grade">грейд {card.grade ?? "не указан"}</span>
      </p>
    </header>
  );
}

export default async function MyCardPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const card = await myCard(await database(), viewer);
  return (
    <>
      <Band nav={navOf(viewer, "card")} crumbs={[]} title="Моя карточка" />
      <main id="main-content" className="wrap">
        <section className="card own-card" aria-labelledby="own-card-name">
          <Identity card={card} />
          <dl className="own-card-facts">
            {factsOf(card).map((fact) => (
              <div key={fact.title} className="own-card-fact">
                <dt className="sub own-card-caption">{fact.title}</dt>
                <dd className="own-card-value">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </>
  );
}
