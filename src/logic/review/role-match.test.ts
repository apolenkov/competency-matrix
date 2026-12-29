// The roles a person's answers show: the share of every role, its own minimum, the order of roles.
import assert from "node:assert/strict";
import test from "node:test";

import { skill } from "./pairs.fixtures.ts";
import {
  DEFAULT_ROLE_MINIMUM,
  matchRoles,
  type RoleMatch,
  type RoleMatchQuery,
} from "./role-match.ts";
import { scoreOf } from "./score.ts";

const THRESHOLDS = [0, 0.4, 0.7, 0.85];

// Role 0 is development, role 1 is organization, role 2 is the empty one an administrator added.
const SKILLS = [
  skill("dev-1", [500, 0, 0]),
  skill("dev-2", [500, 0, 0]),
  skill("org-1", [0, 500, 0]),
  skill("org-2", [0, 500, 0]),
];

function query(marks: readonly { id: string; self: number | null; lead: number | null }[]) {
  const base: RoleMatchQuery = { skills: SKILLS, thresholds: THRESHOLDS, marks };
  return matchRoles(base);
}

function of(byRole: readonly RoleMatch[], role: number): RoleMatch {
  const found = byRole.find((match) => match.role === role);
  assert.ok(found !== undefined, `role ${role} is missing`);
  return found;
}

test("every zero mark is an answer: zero percent, nothing left to ask", () => {
  const { byRole, order } = query([
    { id: "dev-1", self: 0, lead: null },
    { id: "dev-2", self: 0, lead: null },
    { id: "org-1", self: 0, lead: null },
    { id: "org-2", self: 0, lead: null },
  ]);
  for (const role of [0, 1]) {
    assert.deepEqual(of(byRole, role), {
      role,
      percentage: 0,
      minimum: DEFAULT_ROLE_MINIMUM,
      meetsMinimum: false,
      unanswered: 0,
    });
  }
  assert.deepEqual(order, [0, 1, 2], "alike roles keep the order of the catalogue");
});

test("only development answered: full developer, an empty organization asked for", () => {
  const { byRole, order } = query([
    { id: "dev-1", self: 3, lead: null },
    { id: "dev-2", self: 3, lead: null },
  ]);
  assert.equal(of(byRole, 0).percentage, 100);
  assert.ok(of(byRole, 0).meetsMinimum);
  assert.equal(of(byRole, 0).unanswered, 0);
  assert.equal(of(byRole, 1).percentage, 0);
  assert.equal(of(byRole, 1).unanswered, 2, "both organization skills have no answer");
  assert.deepEqual(order, [0, 1, 2]);
});

test("half development and half organization: both roles at half, both at or over the minimum", () => {
  const { byRole } = query([
    { id: "dev-1", self: 3, lead: null },
    { id: "dev-2", self: 0, lead: null },
    { id: "org-1", self: 3, lead: null },
    { id: "org-2", self: 0, lead: null },
  ]);
  for (const role of [0, 1]) {
    assert.equal(of(byRole, role).percentage, 50, `role ${role}`);
    assert.ok(of(byRole, role).meetsMinimum, `role ${role} reaches the default 40`);
    assert.equal(of(byRole, role).unanswered, 0);
  }
});

test("an unanswered skill is not a zero: the role reports how many answers it misses", () => {
  const { byRole } = query([
    { id: "dev-1", self: 3, lead: null },
    { id: "dev-2", self: 3, lead: null },
    { id: "org-1", self: 3, lead: null },
  ]);
  assert.equal(of(byRole, 0).percentage, 100);
  assert.equal(of(byRole, 0).unanswered, 0);
  // Half the weight of the organization role is marked, the other half stays without an answer.
  assert.equal(of(byRole, 1).percentage, 50);
  assert.equal(of(byRole, 1).unanswered, 1);
});

test("a role without skills is offered at zero and asks for nothing", () => {
  const { byRole, order } = query([{ id: "dev-1", self: 3, lead: null }]);
  assert.deepEqual(of(byRole, 2), {
    role: 2,
    percentage: 0,
    minimum: DEFAULT_ROLE_MINIMUM,
    meetsMinimum: false,
    unanswered: 0,
  });
  assert.equal(order.at(-1), 2, "the empty role never leads");
});

test("answering the organization skills moves no number of the developer role", () => {
  const development = [
    { id: "dev-1", self: 3, lead: null },
    { id: "dev-2", self: 1, lead: null },
  ];
  const before = of(query(development).byRole, 0);
  const after = of(
    query([...development, { id: "org-1", self: 3, lead: 3 }, { id: "org-2", self: 3, lead: 3 }])
      .byRole,
    0,
  );
  assert.deepEqual(after, before);
});

test("a share just under the minimum is not rounded up to it", () => {
  const skills = [skill("a", [1199]), skill("b", [1801])];
  const { byRole } = matchRoles({
    skills,
    thresholds: THRESHOLDS,
    marks: [
      { id: "a", self: 3, lead: 3 },
      { id: "b", self: 0, lead: 0 },
    ],
  });
  assert.equal(of(byRole, 0).percentage, 39.96);
  assert.equal(of(byRole, 0).meetsMinimum, false);
});

test("the percentage preserves tenths of a point below a level or minimum", () => {
  const cases = [
    [760, 0, 50.67, "Middle"],
    [901, 3, 69.97, "Middle"],
    [900, 3, 70, "Senior"],
  ] as const;
  for (const [weight, other, expected, level] of cases) {
    const skills = [skill("a", [weight]), skill("b", [1000 - weight])];
    const marks = [
      { id: "a", self: 2, lead: 2 },
      { id: "b", self: other, lead: other },
    ];
    const { byRole } = matchRoles({ skills, thresholds: THRESHOLDS, marks, minimums: [70] });
    assert.equal(of(byRole, 0).percentage, expected);
    assert.equal(of(byRole, 0).meetsMinimum, expected >= 70);
    const result = scoreOf({ skills, thresholds: THRESHOLDS, role: 0 }, marks);
    assert.deepEqual([result.points, result.level], [Math.round(expected * 100) / 10, level]);
  }
});

test("the minimum is the data of the catalogue, forty where it says nothing", () => {
  assert.equal(DEFAULT_ROLE_MINIMUM, 40);
  const answers = query([
    { id: "dev-1", self: 3, lead: null },
    { id: "dev-2", self: 0, lead: null },
    { id: "org-1", self: 3, lead: null },
    { id: "org-2", self: 0, lead: null },
  ]);
  // Both roles stand at 50 %.
  const strict = matchRoles({
    skills: SKILLS,
    thresholds: THRESHOLDS,
    minimums: [60, 30],
    marks: [
      { id: "dev-1", self: 3, lead: null },
      { id: "dev-2", self: 0, lead: null },
      { id: "org-1", self: 3, lead: null },
      { id: "org-2", self: 0, lead: null },
    ],
  });
  assert.equal(of(answers.byRole, 0).minimum, 40, "the old catalogue says nothing");
  assert.equal(of(strict.byRole, 0).minimum, 60);
  assert.equal(of(strict.byRole, 1).minimum, 30);
  assert.equal(of(strict.byRole, 0).meetsMinimum, false);
  assert.equal(of(strict.byRole, 1).meetsMinimum, true);
  assert.equal(of(strict.byRole, 2).minimum, 40, "a role the data passed over keeps the default");
});
