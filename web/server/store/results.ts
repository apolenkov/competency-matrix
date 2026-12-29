/**
Issued results. The database refuses to change them, and nothing in them is worked out again.
*/
import { z } from "zod";

import type { Prisma } from "../../generated/client.ts";
import type { Selection, Store } from "./database.ts";
import type { Unseen } from "./ratings.ts";

const scoreSchema = z.object({
  points: z.number(),
  level: z.string().nullable(),
  isPreliminary: z.boolean(),
});

const stepSchema = z.object({
  skillId: z.string(),
  name: z.string(),
  topic: z.string(),
  from: z.number(),
  to: z.number(),
  points: z.number(),
});

const skillSchema = z.object({
  id: z.string(),
  name: z.string(),
  topic: z.string(),
  weight: z.number(),
  self: z.number().nullable(),
  selfNote: z.string(),
  lead: z.number().nullable(),
  leadNote: z.string(),
});

const thresholdSchema = z.object({ level: z.string(), from: z.number() });

/**
Everything the result shows, as it was at the issue: later changes of weights, names and rules leave it alone.
*/
const contentSchema = z.object({
  format: z.literal(1),
  personName: z.string(),
  roleName: z.string(),
  reviewerName: z.string(),
  periodTitle: z.string(),
  assignedLevel: z.string(),
  agreement: z.string(),
  score: scoreSchema,
  thresholds: z.array(thresholdSchema),
  growth: z.object({
    nextLevel: z.string().nullable(),
    missing: z.number(),
    steps: z.array(stepSchema),
    reached: z.number(),
  }),
  leadAbove: z.object({ count: z.number(), points: z.number() }),
  skills: z.array(skillSchema),
});

export type ResultContent = z.infer<typeof contentSchema>;

export interface IssuedCopy {
  readonly id: string;
  readonly number: number;
  readonly issuedAt: Date;
  readonly readAt: Date | null;
  readonly content: ResultContent;
}

export async function lastResult(store: Store, reviewId: string): Promise<IssuedCopy | null> {
  const row = await store.issuedResult.findFirst({
    where: { reviewId },
    orderBy: { number: "desc" },
    include: { receipt: true },
  });
  if (row === null) return null;
  const { id, number, issuedAt, receipt } = row;
  const content = contentSchema.parse(row.content);
  return { id, number, issuedAt, readAt: receipt?.readAt ?? null, content };
}

export async function addResult(
  store: Store,
  result: {
    readonly reviewId: string;
    readonly issuedById: string;
    readonly number: number;
    readonly content: ResultContent;
  },
): Promise<void> {
  await store.issuedResult.create({ data: result });
}

export interface Issue {
  readonly id: string;
  readonly reviewId: string;
  readonly issuedById: string;
  readonly issuedAt: Date;
}

function seenIssues({ viewerId, heldBack }: Unseen): Prisma.IssuedResultWhereInput {
  // A second issue of their own would tell the viewer that the tech lead was asked to correct.
  return { reviewId: { notIn: [...heldBack] }, review: { personId: { not: viewerId } } };
}

/**
Who has issued a result to whom, each once.
*/
export async function issueKinds(
  store: Store,
  unseen: Unseen,
): Promise<Pick<Issue, "reviewId" | "issuedById">[]> {
  const kinds = await store.issuedResult.groupBy({
    by: ["reviewId", "issuedById"],
    where: seenIssues(unseen),
  });
  return kinds;
}

export async function latestIssues(
  store: Store,
  unseen: Unseen,
  { chosen, most }: Selection<Prisma.IssuedResultWhereInput>,
): Promise<Issue[]> {
  return readIssues(store, { AND: [seenIssues(unseen), chosen] }, most);
}

/**
Who issued a result and when: nothing of what is in it leaves the database.
*/
async function readIssues(
  store: Store,
  where: Prisma.IssuedResultWhereInput,
  most: number,
): Promise<Issue[]> {
  return store.issuedResult.findMany({
    where,
    orderBy: { issuedAt: "desc" },
    take: most,
    select: { id: true, reviewId: true, issuedById: true, issuedAt: true },
  });
}
