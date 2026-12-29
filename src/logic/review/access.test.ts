import assert from "node:assert/strict";
import test from "node:test";

import {
  canReadGrade,
  canReadScore,
  canReadSelf,
  canRecallSending,
  readableRatings,
  relationTo,
  type Viewer,
} from "./access.ts";
import { type FilledSkill, type ReviewFacts, stageOf } from "./stage.ts";
import { canHostTalk } from "./talk-host.ts";

const PARTIES = { personId: "employee", reviewerId: "lead" };
const SKILLS = ["a", "b"];
const LEAD = { personId: "lead", isAdmin: false };
const ADMIN_LEAD = { personId: "lead", isAdmin: true };
const EMPLOYEE = { personId: "employee", isAdmin: false };
const ADMIN_EMPLOYEE = { personId: "employee", isAdmin: true };

const row = (skillId: string, side: FilledSkill["side"], rest = {}): FilledSkill => ({
  skillId,
  side,
  isSent: true,
  cannotRate: false,
  authorId: side === "SELF" ? "employee" : "lead",
  ...rest,
});
const SELF = [row("a", "SELF"), row("b", "SELF", { isSent: false })];
const factsOf = (
  lead: readonly FilledSkill[],
  self: readonly FilledSkill[] = SELF,
): ReviewFacts => ({
  skillIds: SKILLS,
  mainSkillIds: ["a"],
  filled: [...self, ...lead],
  isTalkOpen: false,
  isIssued: false,
  hasAcceptedRequest: false,
});
const ALL = [row("a", "LEAD"), row("b", "LEAD", { cannotRate: true })];

const relation = (personId: string, isAdmin: boolean): string =>
  relationTo({ personId, isAdmin }, PARTIES);
const selfFor = (viewer: Viewer, lead: readonly FilledSkill[]): unknown =>
  readableRatings(viewer, PARTIES, factsOf(lead)).self;

test("a person with several roles gets the strictest one", () => {
  assert.equal(relation("employee", true), "self");
  assert.equal(relation("lead", true), "reviewer");
  assert.equal(relation("head", true), "admin");
  assert.equal(relation("colleague", false), "none");
});

test("a review without a tech lead belongs to nobody but the employee and the administrator", () => {
  const parties = { personId: "employee", reviewerId: null };
  assert.equal(relationTo(LEAD, parties), "none");
});

test("the employee never reads the live ratings of the tech lead", () => {
  const readable = readableRatings(EMPLOYEE, PARTIES, factsOf(ALL));
  assert.equal(readable.self, "all");
  assert.deepEqual(readable.lead, new Set());
});

test("the tech lead never reads a self-rating", () => {
  assert.deepEqual(selfFor(LEAD, ALL), new Set());
  assert.equal(readableRatings(LEAD, PARTIES, factsOf(ALL)).lead, "all");
});

test("an administrator who checks reads the sent self-rating after answering every skill", () => {
  assert.deepEqual(selfFor(ADMIN_LEAD, ALL), new Set(["a"]));
  const draft = row("b", "LEAD", { isSent: false });
  const former = row("b", "LEAD", { authorId: "former" });
  for (const last of [[], [draft], [former]]) {
    assert.deepEqual(selfFor(ADMIN_LEAD, [row("a", "LEAD"), ...last]), new Set());
  }
});

test("the administrator reads both sides, a stranger nothing", () => {
  const facts = factsOf([]);
  const head = { personId: "head", isAdmin: true };
  assert.deepEqual(readableRatings(head, PARTIES, facts), { self: "all", lead: "all" });
  const stranger = { personId: "colleague", isAdmin: false };
  const nothing = { self: new Set(), lead: new Set() };
  assert.deepEqual(readableRatings(stranger, PARTIES, facts), nothing);
});

const open = (lead: readonly FilledSkill[], self: readonly FilledSkill[] = SELF) => ({
  facts: factsOf(lead, self),
  isClosed: false,
  selfReaderIds: [],
});

test("only reviewers can recall, regardless of the other side", () => {
  for (const lead of [[], ALL]) {
    assert.equal(canRecallSending(EMPLOYEE, "SELF", open(lead)), false);
  }
  for (const self of [[], SELF]) {
    assert.equal(canRecallSending(LEAD, "LEAD", open(ALL, self)), true);
  }
  assert.equal(canRecallSending(LEAD, "LEAD", open([])), false);
});

test("loaded lead ratings never turn their reader into the answerer of every skill", () => {
  // Loaded from a book, a lead row has no author (null): neither a checking admin nor the
  // assessed admin is thereby treated as having answered, so their recall does not move.
  const loaded = [row("a", "LEAD", { authorId: null }), row("b", "LEAD", { authorId: null })];
  assert.deepEqual(selfFor(ADMIN_LEAD, loaded), new Set());
  for (const lead of [[], loaded]) {
    assert.equal(canRecallSending(ADMIN_EMPLOYEE, "SELF", open(lead)), false);
  }
});

test("a talk, an issue, a closed period and a read self-rating end the recall", () => {
  const state = open(ALL);
  const issued = { ...state, facts: { ...state.facts, isIssued: true } };
  const talking = { ...state, facts: { ...state.facts, isTalkOpen: true } };
  const frozen = [talking, { ...state, isClosed: true }, issued];
  for (const last of frozen) {
    assert.equal(canRecallSending(LEAD, "LEAD", last), false);
  }
  assert.equal(canRecallSending(ADMIN_LEAD, "LEAD", state), false);
  const partly = open([row("a", "LEAD")]);
  assert.equal(canRecallSending(ADMIN_LEAD, "LEAD", partly), true);
  // The rights are gone, what has been read is not.
  assert.equal(canRecallSending(LEAD, "LEAD", { ...state, selfReaderIds: ["lead"] }), false);
});

test("the employee never learns that the administrator has answered for the tech lead", () => {
  const self = [row("a", "SELF"), row("b", "SELF")];
  const facts = { ...factsOf([], self), adminSent: new Set(SKILLS) };
  assert.equal(canReadGrade(EMPLOYEE, PARTIES, facts), false);
  assert.equal(canReadGrade(ADMIN_EMPLOYEE, PARTIES, facts), false);
  const head = { personId: "head", isAdmin: true };
  assert.equal(canReadScore(head, PARTIES, facts), true);
  assert.equal(canReadScore(ADMIN_EMPLOYEE, PARTIES, facts), false);
});

test("the employee never learns of a reconsideration, not even after the issue", () => {
  const issued = { ...factsOf(ALL), isIssued: true, hasAcceptedRequest: true };
  assert.equal(canReadGrade(EMPLOYEE, PARTIES, issued), false);
  assert.equal(canReadGrade(ADMIN_EMPLOYEE, PARTIES, issued), false);
});

test("the tech lead learns nothing through a total, unless the rule gives them the talk", () => {
  const facts = factsOf(ALL);
  const isHosts = canHostTalk(LEAD, "reviewer");
  for (const isTalkOpen of [false, true]) {
    const open = { ...facts, isTalkOpen };
    assert.equal(canReadSelf(LEAD, PARTIES, open), isTalkOpen && isHosts);
    assert.equal(canReadScore(LEAD, PARTIES, open), false);
  }
});

test("the total is for the administrator once both have sent, never for the employee", () => {
  const facts = factsOf([row("a", "LEAD")], [row("a", "SELF"), row("b", "SELF")]);
  const head = { personId: "head", isAdmin: true };
  assert.equal(canReadScore(head, PARTIES, facts), true);
  assert.equal(canReadScore(ADMIN_LEAD, PARTIES, facts), false);
  assert.equal(canReadScore({ personId: "employee", isAdmin: true }, PARTIES, facts), false);
  assert.equal(stageOf(facts), "talking");
});
