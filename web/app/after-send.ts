import type { Viewer } from "../../src/logic/review/access.ts";
import type { LeadSheet, SentLink } from "../contract/sheet.ts";
import { peopleList } from "../server/people-list/people-list.ts";
import { leadTeam } from "../server/person/lead-view.ts";
import type { database } from "../server/store/database.ts";
import { openReview } from "../server/store/reviews.ts";
import { memberWay } from "../ui/admin/dashboard-model.ts";
import { analysisHref } from "../ui/admin/view-address.ts";
import { waitingPeople } from "../ui/admin/waiting-people.ts";
import { isRoleSent } from "../ui/sheet/model.ts";

type Client = Awaited<ReturnType<typeof database>>;

function nextLink(name: string, href: string): SentLink {
  return { title: `Оценить следующего: ${name}`, href, isNext: true };
}

/**
The next one is another person, never the same one under the number of a later period.
*/
interface Sent {
  readonly reviewId: string;
  readonly personId: string;
}

async function adminLinks(client: Client, viewer: Viewer, sheet: Sent): Promise<SentLink[]> {
  const { rows } = await peopleList(client, viewer, "summary");
  // The summary holds the open period only, so a sheet of a closed one gets no link to the analysis.
  const current = rows.find((row) => row.reviewId === sheet.reviewId);
  const next = waitingPeople(rows, viewer.personId).find((row) => row.personId !== sheet.personId);
  const links: SentLink[] = [];
  if (next !== undefined) links.push(nextLink(next.name, memberWay(next, viewer.personId).href));
  if (current !== undefined && current.state !== "hidden") {
    links.push({
      title: `Анализ: ${current.name}`,
      href: analysisHref({ review: sheet.reviewId }),
    });
  }
  return links;
}

async function teamLinks(client: Client, viewer: Viewer, sheet: Sent): Promise<SentLink[]> {
  const team = await leadTeam(client, viewer);
  const next = team.find((row) => row.ratedAt === null && row.personId !== sheet.personId);
  const links: SentLink[] = [];
  if (next !== undefined) links.push(nextLink(next.name, `/group/${next.reviewId}/rating`));
  links.push({ title: "Моя команда", href: "/group" });
  return links;
}

export async function afterSend(
  client: Client,
  viewer: Viewer,
  sheet: LeadSheet,
): Promise<LeadSheet> {
  const { administrator, skills } = sheet;
  const isSent = administrator === undefined ? isRoleSent(skills) : administrator.sentAt !== null;
  if (!isSent) return sheet;
  const { row } = await openReview(client, sheet.reviewId);
  const sent = { reviewId: sheet.reviewId, personId: row.personId };
  const links = viewer.isAdmin
    ? await adminLinks(client, viewer, sent)
    : await teamLinks(client, viewer, sent);
  return { ...sheet, afterSend: links };
}
