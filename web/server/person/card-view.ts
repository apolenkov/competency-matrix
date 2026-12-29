/**
The card of a person as the administrator sees it: the facts and the journal. It reads no ratings
and counts no analysis: the level, the grade check and the points of the roles live in the
analysis alone, which also records the look. The rights of src/logic/review/access.ts still decide
what the journal shows: an administrator who checks this person and has not answered every skill
yet reads nothing that speaks of the self-rating.
*/
import { canReadSelf, type Viewer } from "../../../src/logic/review/access.ts";
import type { PersonCard, PersonEdit, PersonOptions, PersonView } from "../../contract/person.ts";
import { RATING_MODE_NAMES, type RatingMode } from "../../contract/rating-mode.ts";
import type { Prisma, PrismaClient } from "../../generated/client.ts";
import { filteredEntries } from "../admin/journal.ts";
import {
  followMode,
  keepOwnLead,
  refuseOwnCheck,
  type ReviewerChange,
  STALE_REVIEWER,
} from "../admin/reviewers.ts";
import { rightsOf } from "../admin/rights.ts";
import { standInTeam } from "../admin/team-move.ts";
import { keepWayIn } from "../admin/way-in.ts";
import { asAdmin, readAsAdmin } from "../admin/work.ts";
import { closePasswordLink } from "../auth/password-link.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import { NOT_STARTED, readShownState, shownRole } from "../review/shown-state.ts";
import { BOOKS } from "../store/books.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import type { Store } from "../store/database.ts";
import { changedPart, MODE_PART, ROLE_PART, writeDecision } from "../store/journal.ts";
import { activePeople } from "../store/people.ts";
import { didJoinOpenPeriod, lockPeriods } from "../store/periods.ts";
import { changeProducts, LIVE_PRODUCTS } from "../store/products.ts";
import {
  currentReviewOf,
  lockCurrentReviews,
  lockReview,
  type OpenedReview,
} from "../store/reviews.ts";
import { liveRoles } from "../store/roles.ts";
import { lockTeamRows, readTeams } from "../store/teams.ts";
import { newEmailOf } from "./email.ts";
import { personJournal } from "./journal.ts";
const NOT_ALIVE = "Такого человека нет";
const NOT_LEAD = "Сначала смените лида";
const AUTO_ROLE = "подбор по баллам";
const NO_NAME = "Нужно имя";
const OWN_MODE = "Как оценивать вас, решает другой администратор";
const OWN_ROLE = "Свою роль назначает другой администратор";
const STALE_MODE = "Порядок оценки уже изменил другой администратор. Обновите карточку";

const CARD_PERSON = {
  products: LIVE_PRODUCTS,
  jobTitle: { select: { name: true } },
  grade: { select: { name: true } },
  team: { select: { id: true, name: true, lead: { select: { name: true } } } },
} satisfies Prisma.PersonInclude;

type CardRow = Prisma.PersonGetPayload<{ include: typeof CARD_PERSON }>;

interface Source {
  readonly store: Store;
  readonly viewer: Viewer;
  readonly person: CardRow;
  readonly review: OpenedReview | null;
}

/**
The own card names no role, neither the one of the period nor the one another administrator has named, as the
list of people and the team do not; and it leads to no analysis, where the own ratings are closed.
*/
function periodPart({
  viewer,
  person,
  review,
}: Source): Pick<PersonView, "reviewId" | "reviewerId" | "role" | "manualRole"> {
  const { id, role, manualRole } = person;
  const isOwn = viewer.personId === id;
  return {
    reviewId: isOwn ? null : (review?.row.id ?? null),
    reviewerId: isOwn ? null : (review?.row.reviewerId ?? null),
    role: shownRole(viewer, { id, nextRole: manualRole ?? role }, review),
    manualRole: isOwn ? null : manualRole,
  };
}

/**
The own card holds what the own journal does; a blind administrator reads the card the way the
tech lead does, with no word of the self-rating.
*/
function cardJournal({ store, viewer, person, review }: Source): Promise<PersonView["journal"]> {
  const personId = person.id;
  const access = { personId, reviewId: review?.row.id ?? null };
  if (viewer.personId === personId) return personJournal(store, { ...access, scope: "own" });
  return review === null || canReadSelf(viewer, review.row, review.facts)
    ? filteredEntries(store, viewer, { personId })
    : personJournal(store, { ...access, scope: "lead" });
}

async function viewOf(source: Source): Promise<PersonView> {
  const { store, viewer, person, review } = source;
  return {
    ...periodPart(source),
    personId: person.id,
    name: person.name,
    email: person.email,
    isFemale: person.isFemale,
    ...(review === null ? NOT_STARTED : await readShownState(store, viewer, review)),
    products: person.products.map((link) => link.product),
    jobTitleId: person.jobTitleId,
    gradeId: person.gradeId,
    team: person.team === null ? null : { id: person.team.id, name: person.team.name },
    leadName: person.team?.lead?.name ?? null,
    ratingMode: viewer.personId === person.id ? null : person.ratingMode,
    rights: viewer.personId === person.id ? null : await rightsOf(store, person),
    journal: await cardJournal(source),
  };
}

async function optionsOf(store: Store): Promise<PersonOptions> {
  const [jobTitles, grades, teams, roles, people, products] = await Promise.all([
    BOOKS.job.rows(store),
    BOOKS.grade.rows(store),
    readTeams(store),
    liveRoles(store),
    activePeople(store),
    BOOKS.product.rows(store),
  ]);
  return {
    products: products.map(({ id, name }) => ({ id, name })),
    jobTitles: jobTitles.map(({ id, name }) => ({ id, name })),
    grades: grades.map(({ id, name }) => ({ id, name })),
    teams: teams.map(({ id, name }) => ({ id, name })),
    roles: roles.map(({ name }) => name),
    reviewers: people.map(({ id, name }) => ({ id, name })),
  };
}

function pairAround(ids: readonly string[], personId: string): [string | null, string | null] {
  const place = ids.indexOf(personId);
  return [ids[place - 1] ?? null, ids[place + 1] ?? null];
}

async function findAlive(store: Store, personId: string): Promise<CardRow> {
  const card = await store.person.findFirst({
    where: { id: personId, deletedAt: null },
    include: CARD_PERSON,
  });
  if (card === null) throw new Refusal(NOT_ALIVE);
  return card;
}

async function bundleOf(store: Store, viewer: Viewer, personId: string): Promise<PersonCard> {
  const person = await findAlive(store, personId);
  const [review, people, leadsTeam] = await Promise.all([
    currentReviewOf(store, personId),
    activePeople(store),
    store.team.findFirst({
      where: { leadId: personId, deletedAt: null },
      select: { id: true, name: true },
    }),
  ]);
  const [previousId, nextId] = pairAround(
    people.map(({ id }) => id),
    personId,
  );
  return {
    view: await viewOf({ store, viewer, person, review }),
    options: await optionsOf(store),
    prevId: previousId,
    nextId,
    leadsTeam: leadsTeam === null ? null : { id: leadsTeam.id, name: leadsTeam.name },
  };
}

export function personCard(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<PersonCard> {
  // The card offers the roles: an empty catalogue is filled here as on the screen of the roles.
  return readAsAdmin(client, viewer, async (store) => {
    await lockCatalog(store);
    return bundleOf(store, viewer, personId);
  });
}

export async function personView(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<PersonView> {
  const { view } = await personCard(client, viewer, personId);
  return view;
}

/**
A card opened before another administrator's change does not undo it: a new mode goes only with the one
it replaces.
*/
function refuseStaleMode(person: CardRow, { ratingMode, ratingModeWas }: PersonEdit): void {
  const isNew = ratingMode !== undefined && ratingMode !== person.ratingMode;
  refuseIf(isNew && ratingModeWas !== person.ratingMode, STALE_MODE);
}

/**
Who checks the person now; after the write, the choice of the reviewer that follows is made over it.
Nothing is said of one's own check.
*/
async function reviewerNow(
  store: Store,
  actorId: string,
  personId: string,
): Promise<string | null> {
  if (actorId === personId) return null;
  const review = await currentReviewOf(store, personId);
  return review?.row.reviewerId ?? null;
}

/**
Check before moving the team or mode. A refusal on one's own card would reveal the reviewer.
*/
async function refuseStaleReviewer(
  store: Store,
  actorId: string,
  { personId, reviewerWas, pickedReviewer }: PersonEdit,
): Promise<void> {
  if (reviewerWas === undefined || actorId === personId) return;
  const now = await reviewerNow(store, actorId, personId);
  refuseIf(![reviewerWas, pickedReviewer].includes(now), STALE_REVIEWER);
}

function modePart(was: RatingMode, next: RatingMode | undefined): string | null {
  return next === undefined
    ? null
    : changedPart(MODE_PART, RATING_MODE_NAMES[was], RATING_MODE_NAMES[next]);
}

function sexWord(isFemale: boolean): string {
  return isFemale ? "она" : "он";
}

function knownName(
  rows: readonly { id: string; name: string }[],
  id: string | null,
  problem: string,
): string | null {
  if (id === null) return null;
  const found = rows.find((row) => row.id === id);
  refuseIf(found === undefined, problem);
  return found?.name ?? null;
}

interface ChangeParts {
  readonly reviewer?: ReviewerChange | undefined;
  readonly parts: readonly string[];
  readonly isTeamMoved: boolean;
}

function changeParts(person: CardRow, edit: PersonEdit, names: PersonNames): ChangeParts {
  const parts = [
    changedPart("имя", person.name, edit.name),
    // The address itself stays out of the journal.
    names.email === person.email ? null : "почта изменена",
    changedPart("должность", person.jobTitle?.name ?? null, names.jobTitle),
    changedPart("грейд HR", person.grade?.name ?? null, names.grade),
    changedPart(ROLE_PART, person.manualRole ?? AUTO_ROLE, edit.manualRole ?? AUTO_ROLE),
    edit.isFemale === undefined
      ? null
      : changedPart("обращение", sexWord(person.isFemale), sexWord(edit.isFemale)),
    modePart(person.ratingMode, edit.ratingMode),
  ].filter((piece): piece is string => piece !== null);
  const teamWas = person.team?.name ?? null;
  const moved = changedPart("команда", teamWas, names.team);
  return {
    parts: moved === null ? parts : [...parts, moved],
    isTeamMoved: moved !== null,
  };
}

interface PersonNames {
  readonly jobTitle: string | null;
  readonly grade: string | null;
  readonly team: string | null;
  readonly email: string | null;
}

// Refuse own mode edits before comparing modes, so the refusal cannot reveal the mode.
async function editOf(store: Store, actorId: string, edit: PersonEdit): Promise<ChangeParts> {
  const name = edit.name.trim();
  refuseIf(name === "", NO_NAME);
  const person = await findAlive(store, edit.personId);
  refuseIf(actorId === person.id && edit.ratingMode !== undefined, OWN_MODE);
  refuseStaleMode(person, edit);
  const isSameTeam = edit.teamId === person.teamId;
  const choice = isSameTeam ? edit : { ...edit, pickedReviewer: undefined };
  await refuseStaleReviewer(store, actorId, choice);
  const [jobTitles, grades, teams, roles] = await Promise.all([
    BOOKS.job.rows(store),
    BOOKS.grade.rows(store),
    readTeams(store),
    liveRoles(store),
  ]);
  const names: PersonNames = {
    jobTitle: knownName(jobTitles, edit.jobTitleId, "Такой должности нет"),
    grade: knownName(grades, edit.gradeId, "Такого грейда нет"),
    team: knownName(teams, edit.teamId, "Такой команды нет"),
    email: await newEmailOf(store, { actorId, person, typed: edit.email }),
  };
  refuseIf(
    edit.manualRole !== null && roles.every((role) => role.name !== edit.manualRole),
    "Такой роли нет",
  );
  const hasOwnTeam = await isTeamLead(store, edit.personId);
  refuseIf(!isSameTeam && hasOwnTeam, NOT_LEAD);
  const manualRole = manualRoleOf(actorId, person, edit);
  return await applyEdit(store, { actorId, person, edit: { ...edit, name, manualRole }, names });
}

/**
Nobody names their own role. The own card does not show it, so an empty field there keeps what is written.
*/
function manualRoleOf(actorId: string, person: CardRow, edit: PersonEdit): string | null {
  if (actorId !== person.id) return edit.manualRole;
  refuseIf(edit.manualRole !== null, OWN_ROLE);
  return person.manualRole;
}

async function isTeamLead(store: Store, personId: string): Promise<boolean> {
  const led = await store.team.count({ where: { leadId: personId, deletedAt: null } });
  return led > 0;
}

interface EditSubject {
  readonly actorId: string;
  readonly person: CardRow;
  readonly edit: PersonEdit;
  readonly names: PersonNames;
}

/**
The link was given to whoever reads the old mail, so it closes with the change.
*/
function writeEmail(store: Store, personId: string, email: string | null): Promise<void> {
  return keepWayIn(store, personId, async () => {
    await store.person.update({ where: { id: personId }, data: { email } });
    await closePasswordLink(store, personId);
  });
}

/**
Writes who rates the person and moves the open check after it. A started talk or an issued result
stays as it is.
*/
async function writeMode(
  store: Store,
  { actorId, person, edit }: EditSubject,
): Promise<ReviewerChange | undefined> {
  const { ratingMode } = edit;
  if (ratingMode === undefined || ratingMode === person.ratingMode) return;
  const review = await currentReviewOf(store, person.id);
  // First of all: a person who leaves the assessment takes the way back away from their checker.
  if (review !== null) refuseOwnCheck(actorId, review, { to: null });
  const facts = review?.facts;
  refuseIf(facts?.isIssued === true, "Итог уже выдан");
  refuseIf(facts?.isTalkOpen === true, "Разговор начат, порядок оценки не меняют");
  // Taken before the write: a person who is not rated has no open review to find any more.
  const held = review === null ? null : await lockReview(store, review.row.id);
  await store.person.update({ where: { id: person.id }, data: { ratingMode } });
  return followMode(store, actorId, { personId: person.id, ratingMode, held });
}

/**
A new team moves the check first, then the chosen mode has the last word.
*/
async function moveCheck(
  store: Store,
  subject: EditSubject,
  isTeamMoved: boolean,
): Promise<ReviewerChange | undefined> {
  const { actorId, person, edit } = subject;
  const moved = isTeamMoved
    ? await standInTeam(store, { actorId, personId: person.id, teamId: edit.teamId })
    : undefined;
  return (await writeMode(store, subject)) ?? moved;
}

async function applyEdit(store: Store, subject: EditSubject): Promise<ChangeParts> {
  const { person, edit, names } = subject;
  const parts = changeParts(person, edit, names);
  const changed = await changeProducts(store, person, edit.productChanges);
  const changes = changed === null ? parts : { ...parts, parts: [...parts.parts, changed] };
  await store.person.update({
    where: { id: person.id },
    data: {
      name: edit.name,
      jobTitleId: edit.jobTitleId,
      gradeId: edit.gradeId,
      manualRole: edit.manualRole,
      ...(edit.isFemale !== undefined && { isFemale: edit.isFemale }),
    },
  });
  if (names.email !== person.email) await writeEmail(store, person.id, names.email);
  const reviewer = await moveCheck(store, subject, changes.isTeamMoved);
  return { ...changes, reviewer };
}

/**
Only on the same team can a receipt update the expected reviewer. All edits still go through.
*/
async function afterMove(store: Store, actorId: string, edit: PersonEdit): Promise<PersonEdit> {
  const { saveId, personId, reviewerWas } = edit;
  if (saveId === undefined || reviewerWas === undefined || personId === actorId) return edit;
  const receipt = await store.auditEvent.findUnique({
    where: { id: saveId, action: "CHANGE_PERSON", actorId, targetId: personId },
    select: { reviewId: true, fromReviewerId: true, toReviewerId: true },
  });
  if (receipt === null) return edit;
  const person = await findAlive(store, personId);
  refuseIf(person.teamId !== edit.teamId, STALE_REVIEWER);
  const current = await currentReviewOf(store, personId);
  refuseIf(
    current === null ||
      receipt.fromReviewerId !== reviewerWas ||
      receipt.reviewId !== current.row.id,
    STALE_REVIEWER,
  );
  return { ...edit, reviewerWas: receipt.toReviewerId, saveId: undefined };
}

async function lockCard(store: Store): Promise<void> {
  // First of the locks, as in opening and closing a period: neither may slip past the new role.
  await lockPeriods(store);
  await lockCatalog(store);
  await lockTeamRows(store);
  await lockCurrentReviews(store);
}

export function savePerson(
  client: PrismaClient,
  viewer: Viewer,
  request: PersonEdit,
): Promise<string | null> {
  const actorId = viewer.personId;
  return asAdmin(client, viewer, async (store) => {
    await lockCard(store);
    const edit = await afterMove(store, actorId, request);
    const { parts, reviewer } = await keepOwnLead(store, actorId, () =>
      editOf(store, actorId, edit),
    );
    const joiner = { personId: edit.personId, actorId };
    const hasJoined = edit.manualRole !== null && (await didJoinOpenPeriod(store, joiner));
    if (hasJoined || parts.length > 0) {
      await writeDecision(store, {
        ...(reviewer !== undefined && edit.reviewerWas !== undefined && { id: edit.saveId }),
        actorId,
        action: "CHANGE_PERSON",
        targetId: edit.personId,
        ...reviewer,
        // Without a changed field the journal names the person.
        ...(parts.length > 0 && { subject: parts.join("; ") }),
      });
    }
    return reviewerNow(store, actorId, edit.personId);
  });
}
