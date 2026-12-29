import type { SignedIn } from "../server/auth/session.ts";
import type { Nav } from "../ui/band.tsx";
import type { SectionTab } from "../ui/shell/section-tabs.tsx";

/**
The places a screen can stand in: the section the screen belongs to stays lit in the menu.
The administrator works in five sections; a card
of a person or a role reads through its section but carries no tab of its own.
The page of an absent address stands nowhere and lights no section.
*/
export type Section =
  | "period"
  | "group"
  | "group-review"
  | "analysis"
  | "people"
  | "person"
  | "teams"
  | "roles"
  | "role"
  | "products"
  | "jobs"
  | "grades"
  | "journal"
  | "deleted"
  | "rating"
  | "card"
  | "my-journal"
  | "nowhere";

type Link = Nav["links"][number];

const GROUP: ReadonlySet<Section> = new Set(["group", "group-review"]);
const PEOPLE: ReadonlySet<Section> = new Set(["people", "person", "teams"]);
const DICTS: ReadonlySet<Section> = new Set([
  "roles",
  "role",
  "products",
  "jobs",
  "grades",
  "deleted",
]);
// The tab roots of the sections: a card of the section stands among none of them.
const PEOPLE_TABS: ReadonlySet<Section> = new Set(["people", "teams"]);
const DICT_TABS: ReadonlySet<Section> = new Set(["roles", "products", "jobs", "grades", "deleted"]);

function isGrades(section: Section, isChecker: boolean): boolean {
  return section === "period" || (isChecker && GROUP.has(section));
}

function tab(title: string, href: string, isActive: boolean): SectionTab {
  return { title, href, active: isActive };
}

/*
The tabs of one section of the administrator: the same line under the title on every tab
screen of the section. A card carries no tabs, only the lit section.
*/
function peopleTabs(section: Section): readonly SectionTab[] {
  return [
    tab("Список", "/admin/people", section === "people"),
    tab("Команды", "/admin/teams", section === "teams"),
  ];
}

function dictTabs(section: Section): readonly SectionTab[] {
  return [
    tab("Навыки", "/admin/roles", section === "roles"),
    tab("Продукты", "/admin/dictionaries", section === "products"),
    tab("Должности", "/admin/dictionaries/jobs", section === "jobs"),
    tab("Грейды", "/admin/dictionaries/grades", section === "grades"),
  ];
}

export function adminTabs(section: Section): readonly SectionTab[] {
  if (PEOPLE_TABS.has(section)) return peopleTabs(section);
  return DICT_TABS.has(section) ? dictTabs(section) : [];
}

/*
The five sections of the administrator: each opens on its first address, and the point
stands lit on every tab and every card of the section.
*/
function adminLinks(section: Section, isChecker: boolean): readonly Link[] {
  const link = (title: string, href: string, isActive: boolean): Link => ({
    title,
    href,
    active: isActive,
  });
  return [
    link("Дашборд", "/admin", isGrades(section, isChecker)),
    link("Анализ", "/admin/analysis", section === "analysis"),
    link("Люди", "/admin/people", PEOPLE.has(section)),
    link("Справочники", "/admin/roles", DICTS.has(section)),
    link("Журнал", "/admin/journal", section === "journal"),
  ];
}

function shown(isOn: boolean, link: Link): readonly Link[] {
  return isOn ? [link] : [];
}

/*
The points a person carries beside the sections: they stay separate, as they were, and
the checking administrator finds the own people on the dashboard instead.
*/
function ownLinks(viewer: SignedIn, section: Section): readonly Link[] {
  const link = (title: string, href: string, isActive: boolean): Link => ({
    title,
    href,
    active: isActive,
  });
  const { isAdmin, isReviewer, isAssessed } = viewer;
  return [
    ...shown(isReviewer && !isAdmin, link("Моя команда", "/group", GROUP.has(section))),
    ...shown(isAssessed, link("Оценить навыки", "/my/rating", section === "rating")),
    ...shown(isAssessed, link("Моя карточка", "/my/card", section === "card")),
    // The section journal of an administrator already holds the records about them.
    ...shown(isAssessed && !isAdmin, link("Журнал", "/my/journal", section === "my-journal")),
  ];
}

function cardOf({ isAssessed, isAdmin, personId }: SignedIn): string | undefined {
  if (isAssessed) return "/my/card";
  return isAdmin ? `/admin/person/${encodeURIComponent(personId)}` : undefined;
}

function whoOf({ name, isAdmin, isReviewer }: SignedIn): string {
  if (isAdmin) return `${name}, администратор`;
  return isReviewer ? `${name}, лид` : name;
}

/**
The menu, the tabs and the name in the head of a signed-in person.
*/
export function navOf(viewer: SignedIn, section: Section): Nav {
  const { isAdmin, isReviewer } = viewer;
  const links = [...(isAdmin ? adminLinks(section, isReviewer) : []), ...ownLinks(viewer, section)];
  const cardHref = cardOf(viewer);
  return {
    ...(cardHref !== undefined && { cardHref }),
    links,
    tabs: isAdmin ? adminTabs(section) : [],
    who: whoOf(viewer),
  };
}
