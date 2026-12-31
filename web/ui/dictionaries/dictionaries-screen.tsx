"use client";

import "./dictionaries.css";

import type { JSX } from "react";

import type { CatalogSkill } from "../../contract/catalog.ts";
import type { Dictionaries, DictionaryKind, DictionaryRow } from "../../contract/dictionaries.ts";
import type { TrashEntry } from "../../contract/people.ts";
import { Problem } from "../admin/problem.tsx";
import { useScreenActions } from "../admin/use-screen-actions.ts";
import { Band, type Nav } from "../band.tsx";
import { TopicSkills } from "../roles/topic-skills.tsx";
import { DeletedEntries } from "./deleted.tsx";
import { DictBlock } from "./dict-block.tsx";

/**
The book a field chooses from: grades for a job title, levels for a grade.
*/
function referencesFor(books: Dictionaries, kind: DictionaryKind): readonly DictionaryRow[] {
  if (kind === "job") return books.grade;
  return kind === "grade" ? books.level : [];
}

/**
Books side by side where the page is wide; the topics with their skills take the whole width, and so
does the book after them.
*/
function columnsOf(kinds: readonly DictionaryKind[], hasSkills: boolean): string {
  if (hasSkills) return "dg-cols dg-wide";
  return kinds.length > 1 ? "dg-cols" : "dg-cols dg-one";
}

/**
Some of the books: add, change, order and delete, a used value
first trading its holders to another one.
*/
export function Books({ kinds, books, control, skills }: BooksProperties): JSX.Element {
  return (
    <div className={columnsOf(kinds, skills !== undefined)}>
      {kinds.map((kind) => (
        <DictBlock
          key={kind}
          kind={kind}
          rows={books[kind]}
          refs={referencesFor(books, kind)}
          control={control}
          inside={
            kind === "stage" && skills !== undefined
              ? (row) => (
                  <TopicSkills topic={row} topics={books.stage} skills={skills} control={control} />
                )
              : undefined
          }
        />
      ))}
    </div>
  );
}

interface BooksProperties {
  readonly kinds: readonly DictionaryKind[];
  readonly books: Dictionaries;
  readonly control: ReturnType<typeof useScreenActions>;
  /**
  The skills to edit under their topics; absent where no topics stand.
  */
  readonly skills?: readonly CatalogSkill[];
}

export interface DictionariesScreenProperties {
  /**
  The books of the open tab.
  */
  readonly kinds: readonly DictionaryKind[];
  readonly books: Dictionaries;
  readonly nav: Nav;
  readonly viewerId: string;
  readonly deleted: readonly TrashEntry[];
  readonly isDeletedOpen: boolean;
}

/**
One tab of the reference books.
*/
export function DictionariesScreen({
  kinds,
  books,
  nav,
  viewerId,
  deleted,
  isDeletedOpen,
}: DictionariesScreenProperties): JSX.Element {
  const control = useScreenActions(viewerId);
  return (
    <>
      <Band nav={nav} crumbs={[]} title="Справочники" />
      <main id="main-content" className="wrap ad-page">
        <Problem text={control.problem} />
        <Books kinds={kinds} books={books} control={control} />
        <DeletedEntries entries={deleted} control={control} isOpen={isDeletedOpen} />
      </main>
    </>
  );
}
