/**
What the skills and the topics of a questionnaire mean, in the words the administrator keeps now. An explanation
changes no score, so no snapshot holds it: an edit is on the open sheets at once.
*/
import type { TopicAbout } from "../../contract/sheet.ts";
import { isProduct, type PeriodCatalog } from "./catalog.ts";
import type { Store } from "./database.ts";

const PRODUCT_ABOUT = "Что умеешь в продукте: 0 — не работал, 3 — веду сам";
const PRODUCTS_ABOUT = "Знание продукта не влияет на уровень и соответствие роли.";

type SheetRow = PeriodCatalog["skills"][number];

export interface Explanations {
  /**
  Under the names the topics have in the questionnaire; empty when a topic has no words.
  */
  readonly topicAbout: readonly TopicAbout[];
  /**
  The own words of the skill, else those of its topic, else nothing.
  */
  readonly aboutOf: (skill: SheetRow) => string;
}

async function topicsByName(store: Store, names: string[]): Promise<ReadonlyMap<string, string>> {
  const rows = await store.stage.findMany({
    where: { name: { in: names } },
    select: { name: true, about: true, deletedAt: true },
  });
  // A living topic wins over a deleted one of the same name.
  const ordered = rows.toSorted(
    (a, b) => Number(b.deletedAt !== null) - Number(a.deletedAt !== null),
  );
  return new Map(ordered.map(({ name, about }) => [name, about.trim()]));
}

type SkillWords = Awaited<ReturnType<typeof skillWords>>;

/**
Only the rows of the sheet are asked for: what is new in the catalogue stays unknown until its assessment.
*/
async function skillWords(store: Store, sheet: readonly SheetRow[]) {
  const rows = await store.skill.findMany({
    where: { id: { in: sheet.map(({ id }) => id) } },
    select: { id: true, about: true, stage: { select: { name: true, about: true } } },
  });
  return new Map(rows.map((row) => [row.id, row]));
}

/**
A topic renamed since the start of the assessment is found by its skills.
*/
function renamedAbout(name: string, sheet: readonly SheetRow[], skills: SkillWords): string {
  const names = new Set(sheet.map(({ block }) => block));
  const stages = sheet
    .filter(({ block }) => block === name)
    .flatMap(({ id }) => skills.get(id)?.stage ?? []);
  return stages.find((stage) => !names.has(stage.name))?.about.trim() ?? "";
}

export async function explanationsOf(
  store: Store,
  sheet: readonly SheetRow[],
): Promise<Explanations> {
  const names = [...new Set(sheet.map(({ block }) => block))];
  const topics = await topicsByName(store, names);
  const skills = await skillWords(store, sheet);
  const products = new Set(sheet.filter((row) => isProduct(row)).map(({ block }) => block));
  const aboutTopic = (name: string): string =>
    products.has(name) ? PRODUCTS_ABOUT : (topics.get(name) ?? renamedAbout(name, sheet, skills));
  const topicAbout = names.map((topic) => ({ topic, about: aboutTopic(topic) }));
  const byTopic = new Map(topicAbout.map(({ topic, about }) => [topic, about]));
  const aboutOf = (row: SheetRow): string => {
    if (isProduct(row)) return PRODUCT_ABOUT;
    const own = skills.get(row.id)?.about.trim() ?? "";
    return own === "" ? (byTopic.get(row.block) ?? "") : own;
  };
  return { topicAbout, aboutOf };
}
