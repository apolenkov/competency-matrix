import "../../../ui/person/person.css";

import { type JSX, Suspense } from "react";

import { relationTo } from "../../../../src/logic/review/access.ts";
import { canHostTalk } from "../../../../src/logic/review/talk-host.ts";
import type { AdminRow, RatingsView } from "../../../contract/admin.ts";
import { ratingsView } from "../../../server/admin/ratings-view.ts";
import type { SignedIn } from "../../../server/auth/session.ts";
import { Refusal } from "../../../server/refusal.ts";
import { talkSheet } from "../../../server/review/talk-sheet.ts";
import { database } from "../../../server/store/database.ts";
import { type AnalysisChoice, AnalysisScreen } from "../../../ui/admin/analysis-screen.tsx";
import { EmptyAnalysis } from "../../../ui/admin/empty-analysis.tsx";
import { type Query, resolveSelected, type TalkAccess } from "../../../ui/admin/model.ts";
import { Refused } from "../../../ui/admin/refused.tsx";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";
import { loadAdminSheet } from "../load.ts";
import AnalysisLoading from "./loading.tsx";

type Client = Awaited<ReturnType<typeof database>>;

interface PageProperties {
  readonly searchParams: Promise<Query>;
}

interface ViewResult {
  readonly view: RatingsView | null;
  readonly problem: string;
}

async function readView(client: Client, viewer: SignedIn, reviewId: string): Promise<ViewResult> {
  try {
    return { view: await ratingsView(client, viewer, reviewId), problem: "" };
  } catch (error) {
    if (error instanceof Refusal) return { view: null, problem: error.message };
    throw error;
  }
}

interface Chosen {
  readonly row: AdminRow;
  readonly isClosed: boolean;
}

async function readTalk(
  client: Client,
  viewer: SignedIn,
  { row, isClosed }: Chosen,
): Promise<TalkAccess> {
  const parties = { personId: row.personId, reviewerId: row.reviewer?.personId ?? null };
  const canLead = canHostTalk(viewer, relationTo(viewer, parties)) && row.stage !== null;
  if (!canLead) return { kind: "unavailable" };
  try {
    return { kind: "open", sheet: await talkSheet(client, viewer, row.reviewId), isClosed };
  } catch (error) {
    if (error instanceof Refusal) return { kind: "unavailable" };
    throw error;
  }
}

async function readChoice(
  client: Client,
  viewer: SignedIn,
  chosen: Chosen,
): Promise<AnalysisChoice> {
  const { row } = chosen;
  const { view, problem } = await readView(client, viewer, row.reviewId);
  return { row, view, viewProblem: problem, talk: await readTalk(client, viewer, chosen) };
}

async function AnalysisData({ query }: { readonly query: Query }): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "analysis");
  const sheet = await loadAdminSheet(viewer, "analysis");
  if (typeof sheet === "string") return <Refused nav={nav} title="Анализ" text={sheet} />;
  if (sheet.people.length === 0) return <EmptyAnalysis sheet={sheet} nav={nav} />;
  const row = resolveSelected(
    sheet.people,
    typeof query.review === "string" ? query.review : undefined,
  );
  const isClosed = sheet.closedOn !== null;
  const selected =
    row === undefined ? null : await readChoice(await database(), viewer, { row, isClosed });
  // Each review starts with the comparison filter from its own URL.
  return (
    <AnalysisScreen
      key={row?.reviewId ?? ""}
      sheet={sheet}
      nav={nav}
      viewerId={viewer.personId}
      selected={selected}
    />
  );
}

// A change of review stays on this route and needs its own loading boundary.
export default async function AdminAnalysisPage({
  searchParams,
}: PageProperties): Promise<JSX.Element> {
  const query = await searchParams;
  const review = typeof query.review === "string" ? query.review : "";
  return (
    <Suspense key={review} fallback={<AnalysisLoading />}>
      <AnalysisData query={query} />
    </Suspense>
  );
}
