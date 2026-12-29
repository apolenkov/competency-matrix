import assert from "node:assert/strict";
import test from "node:test";

import { allTopics, cellsOf, GROUPS, grownVariant, MARKS } from "./skyline-data.ts";

const TOTAL_CELLS = 219;

/**
The first word of a mark's change names the June level the grown cells stand on.
*/
const JUNE_LEVELS: Readonly<Record<string, number>> = {
  "не знаю": 0,
  "с помощью": 1,
  "без помощи": 2,
};

function everyCell(): string[] {
  return allTopics().flatMap((topic) => [...cellsOf(topic)]);
}

test("the picture keeps 219 cells in 29 topics of five groups", () => {
  assert.equal(everyCell().length, TOTAL_CELLS);
  assert.equal(allTopics().length, 29);
  assert.equal(GROUPS.length, 5);
});

test("cells stack bottom up: 3, then 2, then 1, then the grown ones, then 0", () => {
  const order = new Map([
    ["3", 0],
    ["2", 1],
    ["1", 2],
    ["g", 3],
    ["0", 4],
  ]);
  for (const topic of allTopics()) {
    const cells = cellsOf(topic);
    const ranks = cells.map((cell) => {
      const rank = order.get(cell);
      assert.ok(rank !== undefined, `cell '${cell}' of '${topic.theme}' is no level`);
      return rank;
    });
    const sorted = [...ranks].toSorted((a, b) => a - b);
    assert.deepEqual(ranks, sorted, `cells of '${topic.theme}' stand out of order`);
    assert.equal(
      cells.length,
      topic.counts.split(" ").reduce((sum, part) => sum + Number(part), 0),
      `counts of '${topic.theme}' lie about its cells`,
    );
  }
});

test("cells grew between June and December, and such cells are on the picture", () => {
  const grown = everyCell().filter((cell) => cell === "g");
  assert.ok(grown.length > 0, "the December view needs red cells");
  for (const topic of allTopics()) {
    const grown = cellsOf(topic).filter((cell) => cell === "g").length;
    const parts = topic.counts.split(" ");
    assert.equal(grown, Number(parts[3]), `grown cells of '${topic.theme}' slip out of the counts`);
  }
});

test("marks name topics that stand on the picture and promise what June shows", () => {
  assert.equal(MARKS.length, 4);
  const topics = allTopics();
  for (const mark of MARKS) {
    const topic = topics.find((own) => own.theme === mark.theme);
    assert.ok(topic !== undefined, `no topic '${mark.theme}'`);
    const index = topics.indexOf(topic);
    assert.ok(
      cellsOf(topic).includes("g"),
      `the mark '${mark.title}' points at a topic without grown cells`,
    );
    const from = mark.change.split(" → ", 1)[0] ?? "";
    assert.equal(
      grownVariant(index),
      JUNE_LEVELS[from],
      `the mark '${mark.title}' shows another June level than its change`,
    );
    assert.ok(mark.x >= 0 && mark.y >= 0, `the mark '${mark.title}' stands off the picture`);
  }
});
