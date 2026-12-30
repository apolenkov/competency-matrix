// Invented people for the training mode. The ratings are generated, so every start gives the same picture.
import { ROLES } from "../../../src/io/catalog-files.ts";
import type { Competency } from "../../../src/logic/unified-model.ts";
import { isProduct } from "../store/catalog.ts";

type TrainingStage = "filling" | "waiting" | "talking" | "issued";

export interface TrainingPerson {
  readonly id: string;
  readonly name: string;
  /**
  Index in ROLES.
  */
  readonly role: number;
  readonly assignedLevel: string;
  readonly stage: TrainingStage;
  readonly mean: number;
  readonly agreement?: string;
  readonly isFemale?: boolean;
}

export interface TrainingRating {
  readonly skillId: string;
  readonly self: number | null;
  readonly lead: number | null;
}

export interface TrainingTeam {
  readonly name: string;
  readonly leadId: string;
  readonly memberIds: readonly string[];
}

const ISSUED_PERSON = "anna-berezova";
const FREE_PERSON = "pavel-roshchin";
const PRODUCT_SENIOR = "igor-lugov";
const DISCUSSED_WITH_GAP = new Set([ISSUED_PERSON, FREE_PERSON]);
/**
The place in the questionnaire of the product this person knows best.
*/
const KNOWN_PRODUCT = 1;

export const TRAINING_LEAD = { id: "viktor-ozerov", name: "Виктор Озеров" };
export const TRAINING_ADMIN = { id: "nina-polevaya", name: "Нина Полевая" };

/**
Teams of the current period: one person stays without a team and without a reviewer.
*/
export const TRAINING_TEAMS: readonly TrainingTeam[] = [
  {
    name: "Платформа",
    leadId: TRAINING_LEAD.id,
    memberIds: [
      TRAINING_LEAD.id,
      ISSUED_PERSON,
      PRODUCT_SENIOR,
      "maria-snegova",
      "denis-polyansky",
    ],
  },
  {
    name: "Сервисы",
    leadId: TRAINING_ADMIN.id,
    memberIds: [TRAINING_ADMIN.id, "olga-klyucheva"],
  },
];

/**
Who checks each person; the free person has no reviewer yet.
*/
export const TRAINING_REVIEWERS: Readonly<Record<string, string | null>> = {
  [ISSUED_PERSON]: TRAINING_LEAD.id,
  [PRODUCT_SENIOR]: TRAINING_LEAD.id,
  "maria-snegova": TRAINING_LEAD.id,
  [FREE_PERSON]: null,
  "olga-klyucheva": TRAINING_LEAD.id,
  "denis-polyansky": TRAINING_LEAD.id,
  "viktor-ozerov": TRAINING_ADMIN.id,
};

/**
Notes to the first skill of a person: they show what the other side may not read yet.
*/
export const TRAINING_NOTES: Readonly<
  Record<string, { readonly self: string; readonly lead?: string }>
> = {
  [PRODUCT_SENIOR]: {
    self: "Перевёл сервис на новую версию без простоя",
    lead: "В ноябре понадобилась помощь с откатом, разобрали вместе",
  },
  "olga-klyucheva": { self: "Собрала общую сетку компонентов для двух проектов" },
};

const DEMO_PEOPLE: readonly TrainingPerson[] = [
  {
    id: ISSUED_PERSON,
    name: "Анна Берёзова",
    isFemale: true,
    role: 2,
    assignedLevel: "Senior",
    mean: 2.02,
    stage: "issued",
    agreement: "К марту закрыть пробелы по безопасности",
  },
  {
    id: PRODUCT_SENIOR,
    name: "Игорь Лугов",
    role: 3,
    assignedLevel: "Middle",
    mean: 2.35,
    stage: "talking",
  },
  {
    id: "maria-snegova",
    name: "Мария Снегова",
    isFemale: true,
    role: 0,
    assignedLevel: "Middle",
    mean: 1.25,
    stage: "issued",
    agreement: "Вести две задачи без замечаний на ревью",
  },
  {
    id: FREE_PERSON,
    name: "Павел Рощин",
    role: 1,
    assignedLevel: "Middle",
    mean: 2,
    stage: "talking",
  },
  {
    id: "olga-klyucheva",
    name: "Ольга Ключева",
    isFemale: true,
    role: 4,
    assignedLevel: "Junior",
    mean: 1.6,
    stage: "waiting",
  },
  {
    id: "denis-polyansky",
    name: "Денис Полянский",
    role: 2,
    assignedLevel: "Junior",
    mean: 1.2,
    stage: "filling",
  },
];
export const TRAINING_PEOPLE = DEMO_PEOPLE.map((person) => ({
  ...person,
  role: person.role % ROLES.length,
}));

const SEED = 7;
const MULTIPLIER = 16_807;
const MODULUS = 2_147_483_647;
/**
How far a topic and a single skill move away from the mean of the person.
*/
const TOPIC_SPREAD = 1.3;
const SKILL_SPREAD = 1.5;
const MIDDLE = 0.5;
/**
The employee rates above the tech lead in 16 skills of 100 and below in 5.
*/
const HIGHER_FROM = 0.84;
const LOWER_TO = 0.05;
/**
The one who is still filling has done this many.
*/
const FILLED = 1;
const HIGHEST = 3;

function mark(value: number): number {
  return Math.max(0, Math.min(HIGHEST, Math.round(value)));
}

function differentFrom(lead: number): number {
  return lead < HIGHEST ? lead + 1 : lead - 1;
}

interface DrawnMark {
  readonly personId: string;
  readonly index: number;
  readonly lead: number;
  readonly drawn: number;
}

function withGap({ personId, index, lead, drawn }: DrawnMark): number {
  return index === 0 && drawn === lead && DISCUSSED_WITH_GAP.has(personId)
    ? differentFrom(lead)
    : drawn;
}

function difference(chance: number): number {
  if (chance > HIGHER_FROM) return 1;
  return chance < LOWER_TO ? -1 : 0;
}

/**
A small repeatable generator: Math.random would give new people at every start.
*/
function repeatable(): () => number {
  let state = SEED;
  return () => {
    state = (state * MULTIPLIER) % MODULUS;
    return state / MODULUS;
  };
}

function ratingsOf(
  person: TrainingPerson,
  skills: readonly Competency[],
  next: () => number,
): TrainingRating[] {
  const topics = new Map<string, number>();
  const own = skills.filter((skill) => (skill.weights[person.role] ?? 0) > 0);
  const ratings = own.map((skill, index) => {
    const shift = topics.get(skill.block) ?? (next() - MIDDLE) * TOPIC_SPREAD;
    topics.set(skill.block, shift);
    // Leave one difference to discuss even in a two-skill review.
    if (index === 0 && person.id === PRODUCT_SENIOR)
      return { skillId: skill.id, self: HIGHEST, lead: HIGHEST - 1 };
    const lead = mark(person.mean + shift + (next() - MIDDLE) * SKILL_SPREAD);
    const drawn = mark(lead + difference(next()));
    const self = withGap({ personId: person.id, index, lead, drawn });
    const isRated = person.stage === "talking" || person.stage === "issued";
    return {
      skillId: skill.id,
      self: person.stage === "filling" && index >= FILLED ? null : self,
      lead: isRated ? lead : null,
    };
  });
  const known = skills.filter((skill) => isProduct(skill))[KNOWN_PRODUCT];
  if (known !== undefined && person.id === PRODUCT_SENIOR) {
    ratings.push({ skillId: known.id, self: HIGHEST, lead: HIGHEST });
  }
  return ratings;
}

export function trainingRatings(
  skills: readonly Competency[],
): ReadonlyMap<string, readonly TrainingRating[]> {
  const next = repeatable();
  return new Map(TRAINING_PEOPLE.map((person) => [person.id, ratingsOf(person, skills, next)]));
}
