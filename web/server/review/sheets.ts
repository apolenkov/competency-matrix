import { FIRST_TOPIC } from "../../../src/io/catalog-files.ts";
import {
  canRecallSending,
  readableRatings,
  relationTo,
  type Viewer,
} from "../../../src/logic/review/access.ts";
import { mainShare } from "../../../src/logic/review/main-skills.ts";
import { isSelfSent, sentBy } from "../../../src/logic/review/stage.ts";
import {
  type AdminAnswers,
  type LeadSheet,
  type PastSending,
  type Rating,
  RATINGS,
  type SelfSheet,
} from "../../contract/sheet.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { FOREIGN, refuseIf } from "../refusal.ts";
import { type AdminRating, adminSendingBehind, readAdminRatings } from "../store/admin-ratings.ts";
import { isProduct } from "../store/catalog.ts";
import { inSnapshot, type Store } from "../store/database.ts";
import { type Explanations, explanationsOf } from "../store/explanations.ts";
import { productIdsOf } from "../store/products.ts";
import {
  type Author,
  hasOwnRatings,
  readRatings,
  type Side,
  type StoredRating,
} from "../store/ratings.ts";
import { askedCorrections } from "../store/requests.ts";
import {
  currentReviewOf,
  type OpenedReview,
  openReview,
  previousReview,
  stateOf,
} from "../store/reviews.ts";
import { sendsBy } from "../store/sends.ts";
import { dayAndTime, periodTitle } from "./wording.ts";

type RatingMap = ReadonlyMap<string, StoredRating>;

function bySkill(rows: readonly StoredRating[], side: Side): RatingMap {
  return new Map(rows.filter((row) => row.side === side).map((row) => [row.skillId, row]));
}

function markOf(rating: { readonly value: number | null } | undefined): Rating | null {
  return RATINGS.find((mark) => mark === rating?.value) ?? null;
}

/**
No sheet names the role: neither the employee nor the tech lead is told it.
*/
function headOf({ row }: OpenedReview): Pick<SelfSheet, "reviewId" | "personName"> {
  return {
    reviewId: row.id,
    personName: row.person.name,
  };
}

/**
The review with the explanations as they are now.
*/
interface Shown extends Pick<Explanations, "aboutOf"> {
  readonly review: OpenedReview;
}

function sheetRowOf(
  skill: OpenedReview["sheet"][number],
  { review, aboutOf }: Shown,
  rating: Omit<StoredRating, "side"> | undefined,
) {
  const { id, name, block } = skill;
  return {
    id,
    name,
    topic: block,
    about: aboutOf(skill),
    isOptional: !review.facts.skillIds.includes(id),
    isPrimary: FIRST_TOPIC[review.row.role] === block,
    value: markOf(rating),
    note: rating?.note ?? "",
    sent: rating != null && rating.sentAt !== null,
  };
}

/**
The client receives ordering and completion flags, not the role name or weights.
*/
function ownSkills(shown: Shown, own: RatingMap): SelfSheet["skills"] {
  return shown.review.sheet.map((skill) => sheetRowOf(skill, shown, own.get(skill.id)));
}

/**
The tech lead rates every skill of the shared sheet: the role of a person is picked by the points of all
roles, so the lead answers what the person answered and what the person did not.
*/
function leadSkills(shown: Shown, lead: RatingMap, main: ReadonlySet<string>): LeadSheet["skills"] {
  return shown.review.sheet.map((skill) => {
    const rating = lead.get(skill.id);
    return {
      ...sheetRowOf(skill, shown, rating),
      cannotRate: rating?.cannotRate ?? false,
      main: main.has(skill.id),
    };
  });
}

/**
The products marked in the card of the person stand first among the products. Only for those who may know the
marks: the person and an administrator. A tech lead does not see them, so their sheet keeps the common order.
*/
async function ownProductsFirst(store: Store, review: OpenedReview): Promise<OpenedReview> {
  const own = await productIdsOf(store, review.row.personId);
  const [products = [], skills = []] = [true, false].map((wanted) =>
    review.sheet.filter((skill) => isProduct(skill) === wanted),
  );
  const placeOf = ({ id }: { readonly id: string }): number => (own.has(id) ? 0 : 1);
  const ordered = products.toSorted((a, b) => placeOf(a) - placeOf(b));
  return { ...review, sheet: [...skills, ...ordered] };
}

async function pastSends(store: Store, author: Author): Promise<PastSending[]> {
  const rows = await sendsBy(store, author);
  return rows.map(({ at, skills }) => ({ at: dayAndTime(at), skills }));
}

export async function selfSheet(store: Store, viewer: Viewer): Promise<SelfSheet | null> {
  const current = await currentReviewOf(store, viewer.personId);
  if (current === null) return null;
  const review = await ownProductsFirst(store, current);
  const { row, facts } = review;
  const rows = await readRatings(store, row.id, readableRatings(viewer, row, facts));
  const isSent = isSelfSent(facts);
  const previous = isSent ? null : await previousReview(store, review);
  const canTakePrevious =
    previous !== null && (await hasOwnRatings(store, previous.id, review.sheetIds));
  const { aboutOf, topicAbout } = await explanationsOf(store, review.sheet);
  return {
    ...headOf(review),
    topicAbout,
    skills: ownSkills({ review, aboutOf }, bySkill(rows, "SELF")),
    canRecall: canRecallSending(viewer, "SELF", stateOf(review)),
    sends: await pastSends(store, {
      reviewId: row.id,
      side: "SELF",
      authorId: viewer.personId,
    }),
    canTakePrevious,
    previousTitle: previous !== null && canTakePrevious ? periodTitle(previous.periodCode) : null,
  };
}

/**
Rights, rows and sends of one moment: a check moved in between gives nothing away.
*/
export function leadSheet(
  client: PrismaClient,
  viewer: Viewer,
  reviewId: string,
): Promise<LeadSheet> {
  return inSnapshot(client, (store) => readLeadSheet(store, viewer, reviewId));
}

async function readLeadSheet(store: Store, viewer: Viewer, reviewId: string): Promise<LeadSheet> {
  const review = await openReview(store, reviewId);
  const { row, facts, catalog, role } = review;
  refuseIf(relationTo(viewer, row) !== "reviewer", FOREIGN);
  const readable = { ...readableRatings(viewer, row, facts), readerId: viewer.personId };
  const rows = await readRatings(store, reviewId, readable);
  const lead = bySkill(rows, "LEAD");
  const asked = row.period.closedAt === null ? await askedCorrections(store, row.id) : [];
  const { aboutOf, topicAbout } = await explanationsOf(store, review.sheet);
  return {
    ...headOf(review),
    topicAbout,
    toCorrect: asked.filter(({ skillId }) => review.sheetIds.has(skillId)),
    canRecall: canRecallSending(viewer, "LEAD", stateOf(review)),
    sends: await pastSends(store, { reviewId, side: "LEAD", authorId: viewer.personId }),
    mainShare: mainShare(catalog.skills, role),
    skills: leadSkills({ review, aboutOf }, lead, new Set(facts.mainSkillIds)),
  };
}

function momentOf(times: readonly number[]): string | null {
  const last = Math.max(0, ...times);
  return last === 0 ? null : new Date(last).toISOString();
}

/**
"Cannot rate" without a reason is no answer yet: it is not offered for sending, and not sent either.
*/
function adminAnswersOf(rows: readonly AdminRating[], behind: Date | null): AdminAnswers {
  const drafts = rows.filter(
    ({ sentAt, value, cannotRate }) => sentAt === null && (value !== null || cannotRate),
  );
  const unsent = drafts
    .filter(({ cannotRate, note }) => !cannotRate || note.trim() !== "")
    .map(({ skillId }) => skillId);
  const moments = rows.map(({ sentAt }) => sentAt?.getTime() ?? 0);
  return {
    unsent,
    sentAt: drafts.length > 0 ? null : momentOf(moments),
    lastSentAt: momentOf([...moments, behind?.getTime() ?? 0]),
  };
}

/**
Where the administrator has written nothing, the row shows what the lead has sent: it counts until the
administrator changes it. No row is locked: a sent answer is corrected and sent again.
*/
function adminSkills(
  shown: Shown,
  admin: ReadonlyMap<string, AdminRating>,
  lead: RatingMap,
): LeadSheet["skills"] {
  const { review } = shown;
  return review.sheet.map((skill) => {
    const own = admin.get(skill.id);
    const rating = own ?? lead.get(skill.id);
    const fallback = own?.value === null && !own.cannotRate ? markOf(lead.get(skill.id)) : null;
    const isAnswer = admin.has(skill.id) || rating?.cannotRate === true;
    return {
      ...sheetRowOf(skill, shown, rating),
      ...(fallback !== null && { value: fallback, clearedToLead: true as const }),
      // The reason of the lead comes only with "cannot rate": the two make one answer.
      note: isAnswer ? (rating?.note ?? "") : "",
      sent: false,
      cannotRate: rating?.cannotRate ?? false,
      main: review.facts.mainSkillIds.includes(skill.id),
    };
  });
}

/**
The administrator rates in place of the tech lead: the same sheet, and its answers are the marks
that count. The drafts of the lead count nowhere, so they are not here either.
*/
export async function adminSheetOf(
  store: Store,
  viewer: Viewer,
  opened: OpenedReview,
): Promise<LeadSheet> {
  const review = await ownProductsFirst(store, opened);
  const { catalog, role, facts, row } = review;
  const answers = await readAdminRatings(store, { reviewId: row.id });
  const behind = await adminSendingBehind(store, { reviewId: row.id }, review.sheetIds);
  const rows = answers.filter(({ skillId }) => review.sheetIds.has(skillId));
  const readable = { self: new Set<string>(), lead: sentBy(facts, "LEAD") };
  const lead = bySkill(await readRatings(store, row.id, readable), "LEAD");
  const isOwnCheck = relationTo(viewer, row) === "reviewer";
  const { aboutOf, topicAbout } = await explanationsOf(store, review.sheet);
  const admin = new Map(rows.map((rating) => [rating.skillId, rating]));
  return {
    ...headOf(review),
    topicAbout,
    toCorrect: [],
    canRecall: false,
    sends: [],
    administrator: adminAnswersOf(rows, behind),
    ...(!isOwnCheck && { inPlaceOf: row.reviewer?.name ?? null }),
    mainShare: mainShare(catalog.skills, role),
    skills: adminSkills({ review, aboutOf }, admin, lead),
  };
}
