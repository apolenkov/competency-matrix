// Fills an empty database with invented people at every stage of the period.
import { ROLES } from "../../../src/io/catalog-files.ts";
import { required } from "../../../src/logic/required.ts";
import type { Viewer } from "../../../src/logic/review/access.ts";
import { roleSkills } from "../../../src/logic/review/main-skills.ts";
import type { Prisma, PrismaClient } from "../../generated/client.ts";
import { issue } from "../review/issue.ts";
import { openTalk, saveAgreement } from "../review/talk-actions.ts";
import { currentCatalog } from "../store/current-catalog.ts";
import { checkMode, inTransaction, type Store } from "../store/database.ts";
import { writeSending } from "../store/sends.ts";
import { writeMembers, writeTeam } from "../store/teams.ts";
import { trainingEmail } from "./accounts.ts";
import {
  TRAINING_ADMIN,
  TRAINING_LEAD,
  TRAINING_NOTES,
  TRAINING_PEOPLE,
  TRAINING_REVIEWERS,
  TRAINING_TEAMS,
  type TrainingPerson,
  type TrainingRating,
  trainingRatings,
} from "./training-people.ts";

const PREVIOUS = {
  code: 202_609,
  closedAt: new Date("2026-10-05T09:00:00Z"),
};
const CURRENT = { code: 202_612 };
const SENT_AT = new Date("2026-12-22T09:00:00Z");
/**
The tech lead is assessed too, by the administrator.
*/
const LEAD_ROLE = 2 % ROLES.length;
/**
What an unfinished skill had in the previous period.
*/
const USUAL_MARK = 2;

type Person = (typeof TRAINING_PEOPLE)[number];
type NewRating = Omit<Prisma.RatingCreateManyInput, "reviewId">;

interface NewReview {
  readonly periodId: string;
  readonly person: Pick<Person, "id" | "role" | "assignedLevel">;
  readonly reviewerId: string | null;
  readonly ratings: readonly NewRating[];
}

const TRAINING_HOST: Viewer = { personId: TRAINING_ADMIN.id, isAdmin: true };

function reviewerOf(id: string): string | null {
  return TRAINING_REVIEWERS[id] ?? null;
}

async function addPeople(store: Store): Promise<void> {
  const people = TRAINING_PEOPLE.map(({ id, name, role, assignedLevel, isFemale }) => ({
    id,
    name,
    isFemale,
    assignedLevel,
    role: required(ROLES[role]),
  }));
  const lead = { ...TRAINING_LEAD, role: required(ROLES[LEAD_ROLE]), assignedLevel: "Senior" };
  const data = [{ ...TRAINING_ADMIN, isAdmin: true, isFemale: true }, lead, ...people];
  await store.person.createMany({
    data: data.map((row) => ({ ...row, email: trainingEmail(row.id) })),
  });
}

async function addTeams(store: Store): Promise<void> {
  for (const { name, leadId, memberIds } of TRAINING_TEAMS) {
    const id = await writeTeam(store, undefined, { name, leadId });
    await writeMembers(store, id, memberIds);
  }
}

async function addReview(
  store: Store,
  review: NewReview,
  catalog: ReturnType<typeof currentCatalog>,
): Promise<void> {
  const { person, periodId, reviewerId, ratings } = review;
  const team = TRAINING_TEAMS.find(({ memberIds }) => memberIds.includes(person.id));
  const { id: reviewId } = await store.review.create({
    data: {
      periodId,
      reviewerId,
      isNamed: reviewerId !== null && reviewerId !== team?.leadId,
      personId: person.id,
      assignedLevel: person.assignedLevel,
      role: required(ROLES[person.role]),
    },
  });
  await store.rating.createMany({ data: ratings.map((rating) => ({ ...rating, reviewId })) });
  const requiredIds = roleSkills(catalog.skills, person.role).map((skill) => skill.id);
  await addSends(store, reviewId, { ratings, requiredIds });
}

/**
The invented ratings were never sent by the action, so their sends are written here.
*/
async function addSends(
  store: Store,
  reviewId: string,
  {
    ratings,
    requiredIds,
  }: { readonly ratings: readonly NewRating[]; readonly requiredIds: readonly string[] },
): Promise<void> {
  for (const side of ["SELF", "LEAD"] as const) {
    const sent = ratings.filter((rating) => rating.side === side && rating.sentAt != null);
    const { authorId, sentAt } = sent[0] ?? {};
    const at = new Date(sentAt ?? 0);
    const author = { reviewId, side, authorId: authorId ?? "" };
    await writeSending(store, author, { kind: "SENT", rows: sent, requiredIds, at });
  }
}

function currentRatings(person: Person, rows: readonly TrainingRating[]): NewRating[] {
  const own = { side: "SELF", authorId: person.id } as const;
  const lead = { side: "LEAD", authorId: TRAINING_LEAD.id, sentAt: SENT_AT } as const;
  const sentAt = person.stage === "filling" ? null : SENT_AT;
  const notes = TRAINING_NOTES[person.id];
  return rows.flatMap(({ skillId, self, lead: checked }, index) => {
    const firstNotes = index === 0 ? notes : undefined;
    return [
      ...(self === null
        ? []
        : [{ ...own, skillId, value: self, sentAt, note: firstNotes?.self ?? "" }]),
      ...(checked === null
        ? []
        : [{ ...lead, skillId, value: checked, note: firstNotes?.lead ?? "" }]),
    ];
  });
}

/**
Three months ago everyone's own rating was one step lower.
*/
function previousRatings(person: Person, rows: readonly TrainingRating[]): NewRating[] {
  return rows.map(({ skillId, self }) => ({
    skillId,
    side: "SELF",
    authorId: person.id,
    sentAt: PREVIOUS.closedAt,
    value: Math.max(0, (self ?? USUAL_MARK) - 1),
  }));
}

async function fill(store: Store): Promise<void> {
  const catalog = currentCatalog();
  await store.installation.create({ data: { mode: "TRAINING" } });
  await addPeople(store);
  await addTeams(store);
  const previous = await store.period.create({ data: { ...PREVIOUS, catalog } });
  const current = await store.period.create({ data: { ...CURRENT, catalog } });
  const ratings = trainingRatings(catalog.skills);
  for (const person of TRAINING_PEOPLE) {
    const rows = required(ratings.get(person.id));
    const reviewerId = reviewerOf(person.id);
    const before = { periodId: previous.id, reviewerId, ratings: previousRatings(person, rows) };
    const now = { periodId: current.id, reviewerId, ratings: currentRatings(person, rows) };
    await addReview(store, { person, ...before }, catalog);
    await addReview(store, { person, ...now }, catalog);
  }
  await addReview(
    store,
    {
      person: { id: TRAINING_LEAD.id, role: LEAD_ROLE, assignedLevel: "Senior" },
      periodId: current.id,
      reviewerId: reviewerOf(TRAINING_LEAD.id),
      ratings: [],
    },
    catalog,
  );
}

async function issuedReviewId(client: PrismaClient, personId: string): Promise<string> {
  const row = await client.review.findFirst({
    where: { personId, period: { closedAt: null } },
    select: { id: true },
  });
  return required(row?.id);
}

/**
A result is issued by the same server action as in the application, never by a direct insert.
*/
async function issuePerson(client: PrismaClient, person: TrainingPerson): Promise<void> {
  const reviewId = await issuedReviewId(client, person.id);
  const target = { viewer: TRAINING_HOST, reviewId };
  await openTalk(client, target);
  if (person.agreement !== undefined) await saveAgreement(client, target, person.agreement);
  await issue(client, target);
}

/**
The actions open their own transaction, so the results are issued after the base data is written.
*/
async function issueResults(client: PrismaClient): Promise<void> {
  for (const person of TRAINING_PEOPLE) {
    if (person.stage === "issued") await issuePerson(client, person);
  }
}

/**
A training database with anything in it stays as it is; a working or loaded one is refused
before any write.
*/
export async function fillTraining(client: PrismaClient): Promise<void> {
  if ((await client.installation.count()) > 0) {
    await checkMode(client, "TRAINING");
    return;
  }
  if ((await client.person.count()) > 0) {
    throw new Error("The database has people but no mode");
  }
  await inTransaction(client, fill);
  await issueResults(client);
}
