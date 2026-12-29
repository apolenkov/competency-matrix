/**
The page a person lands on after the sign-in: the one they have asked for when it is open to them, else the usual
one. Nothing tells that the page exists or that it was refused.
*/
import { returnPath, START_PAGE } from "../../contract/return-path.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { rateOffer } from "../admin/rate-offer.ts";
import { IN_ASSESSMENT } from "../store/reviews.ts";
import type { SignedIn } from "./session.ts";

/**
Where a person starts without having asked for a page.
*/
export function startPage({
  isAdmin,
  isReviewer,
}: Pick<SignedIn, "isAdmin" | "isReviewer">): string {
  if (isAdmin) return "/admin";
  return isReviewer ? "/group" : "/my/rating";
}

type IsOpen = (client: PrismaClient, viewer: SignedIn, id: string) => boolean | Promise<boolean>;

async function hasChecked(
  client: PrismaClient,
  viewer: SignedIn,
  which: { readonly id: string } | { readonly personId: string },
): Promise<boolean> {
  const isOpenOnly = "personId" in which;
  const people = isOpenOnly ? IN_ASSESSMENT : { person: { deletedAt: null } };
  const where = { ...which, ...people, reviewerId: viewer.personId };
  return (await client.review.count({ where })) > 0;
}

/**
Who may open what, the narrow addresses first. An address that is not here is no page to return to.
*/
const PAGES: readonly (readonly [RegExp, IsOpen])[] = [
  [
    /^\/admin\/person\/([^/]+)\/rate$/u,
    async (client, viewer, id) => viewer.isAdmin && (await rateOffer(client, viewer, id)) !== null,
  ],
  [/^\/admin(?:\/|$)/u, (_, { isAdmin }) => isAdmin],
  [
    /^\/group\/person\/([^/]+)$/u,
    (client, viewer, personId) => hasChecked(client, viewer, { personId }),
  ],
  [/^\/group\/([^/]+)\/rating$/u, (client, viewer, id) => hasChecked(client, viewer, { id })],
  [/^\/group$/u, (_, { isReviewer }) => isReviewer],
  [/^\/my\/(?:rating|card|journal|result)$/u, () => true],
];

export async function landingPage(
  client: PrismaClient,
  viewer: SignedIn,
  asked: unknown,
): Promise<string> {
  const address = returnPath(asked);
  if (address === START_PAGE) return startPage(viewer);
  const [page = ""] = address.split("?", 1);
  const [rule, isOpen] = PAGES.find(([pattern]) => pattern.test(page)) ?? [];
  if (rule === undefined || isOpen === undefined) return startPage(viewer);
  const id = rule.exec(page)?.[1] ?? "";
  return (await isOpen(client, viewer, id)) ? address : startPage(viewer);
}
