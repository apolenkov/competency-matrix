/**
The words both journals share: the common one and the one of a person.
*/
import type { AuditAction } from "../../generated/client.ts";

export const SENDING_WORDS = {
  SELF: { SENT: "Самооценка отправлена", RECALLED: "Самооценка отозвана" },
  LEAD: { SENT: "отправлена оценка", RECALLED: "отозвана оценка" },
} as const;
export const CORRECTED = "исправлена оценка";
export const ISSUED = "выдан итог";

const PLURAL = new Intl.PluralRules("ru");
const SKILL_WORDS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "навык", few: "навыка" };

export function skillCount(count: number): string {
  return `${String(count)} ${SKILL_WORDS[PLURAL.select(count)] ?? "навыков"}`;
}

/**
The subject of these says what has happened to a person, so the line needs the name of that person beside it.
*/
export const ABOUT_PERSON: ReadonlySet<AuditAction> = new Set<AuditAction>([
  "CHANGE_PERSON",
  "CHANGE_ACCESS",
  "RATE_AS_ADMIN",
  "CHANGE_PERSONAL_SKILL",
]);

/**
The words of the decisions that name nobody or only one person.
*/
export const EVENT_WORDS: Readonly<Record<AuditAction, string>> = {
  SIGN_IN: "вход",
  VIEW_RATINGS: "просмотр оценок",
  CHANGE_ACCESS: "изменён доступ",
  CHANGE_REVIEWER: "смена проверяющего",
  CHANGE_ROLE: "изменена роль",
  CHANGE_TEAM: "изменена команда",
  OPEN_PERIOD: "период открыт",
  CLOSE_PERIOD: "период закрыт",
  SIGN_IN_LINK: "создана ссылка для входа",
  CHANGE_PERSONAL_SKILL: "личные навыки",
  IMPORT_BOOK: "загружена книга Excel",
  EXPORT_BOOK: "выгружена книга Excel",
  CHANGE_PERSON: "изменён человек",
  RATE_AS_ADMIN: "оценка администратора",
  CHANGE_CATALOG: "изменены роли и навыки",
  CHANGE_DICTIONARY: "изменён справочник",
  DELETE_ENTRY: "удалено",
  RESTORE_ENTRY: "возвращено",
};
