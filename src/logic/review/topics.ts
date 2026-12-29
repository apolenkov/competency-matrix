/**
Topics of one person and of the group. Only skills with both ratings count.
*/
import { finalRating, MAX_RATING } from "../unified-model.ts";
import type { SkillPair } from "./score.ts";

/**
A topic of one or two people says nothing about the group.
*/
const PEOPLE_IN_TOPIC = 3;
const MOST_TOPICS = 8;
/**
Enough to start a talk with; the light topics would only make the sentence longer.
*/
const MOST_STRONG = 2;

interface TopicMean {
  readonly topic: string;
  readonly means: readonly (number | null)[];
  readonly mean: number;
}

function weightOf(pairs: readonly SkillPair[]): number {
  return pairs.reduce((total, { weight }) => total + weight, 0);
}

function byTopic(pairs: readonly SkillPair[]): ReadonlyMap<string, readonly SkillPair[]> {
  return Map.groupBy(pairs, ({ topic }) => topic);
}

function isStrong(pairs: readonly SkillPair[]): boolean {
  return pairs.every(({ self, lead }) => self === MAX_RATING && lead === MAX_RATING);
}

/**
Every skill of the topic has the highest mark on both sides; the two heaviest topics.
*/
export function strongTopics(pairs: readonly SkillPair[]): string[] {
  return [...byTopic(pairs)]
    .filter(([, rows]) => isStrong(rows))
    .toSorted(([, a], [, b]) => weightOf(b) - weightOf(a))
    .slice(0, MOST_STRONG)
    .map(([topic]) => topic);
}

function meanOf(pairs: readonly SkillPair[]): number {
  const sum = pairs.reduce((total, pair) => total + pair.weight * (finalRating(pair) ?? 0), 0);
  return sum / weightOf(pairs);
}

function isCompared({ self, lead }: SkillPair): boolean {
  return self !== null && lead !== null;
}

function topicMeans(pairs: readonly SkillPair[]): ReadonlyMap<string, number> {
  return new Map([...byTopic(pairs)].map(([topic, rows]) => [topic, meanOf(rows)]));
}

function present(means: readonly (number | null)[]): number[] {
  return means.filter((mean) => mean !== null);
}

function average(means: readonly (number | null)[]): number {
  const known = present(means);
  return known.reduce((total, mean) => total + mean, 0) / known.length;
}

/**
The weakest topics of the group, the weakest first. A small group shows the topics all of it has.
*/
export function weakTopics(people: readonly (readonly SkillPair[])[]): TopicMean[] {
  const compared = people.map((pairs) => pairs.filter((pair) => isCompared(pair)));
  const columns = compared.map((pairs) => topicMeans(pairs));
  const topics = new Set(compared.flat().map(({ topic }) => topic));
  const enough = Math.min(PEOPLE_IN_TOPIC, people.length);
  return [...topics]
    .map((topic) => ({ topic, means: columns.map((column) => column.get(topic) ?? null) }))
    .filter(({ means }) => present(means).length >= enough)
    .map((row) => ({ ...row, mean: average(row.means) }))
    .toSorted((a, b) => a.mean - b.mean)
    .slice(0, MOST_TOPICS);
}
