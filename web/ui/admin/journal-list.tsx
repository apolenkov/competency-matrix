import Link from "next/link";
import type { JSX } from "react";

import type { JournalEntry } from "../../contract/admin.ts";

interface JournalRow extends JournalEntry {
  /**
  The person whose card the name opens; absent where there is no card to open.
  */
  readonly whoId?: string | null;
}

export interface JournalListProperties {
  readonly entries: readonly JournalRow[];
  readonly limit: number;
}

function Who({ entry }: { readonly entry: JournalRow }): JSX.Element {
  if (entry.whoId === undefined || entry.whoId === null) return <b>{entry.who}</b>;
  return (
    <Link className="link" href={`/admin/person/${entry.whoId}`}>
      <b>{entry.who}</b>
    </Link>
  );
}

export function JournalList({ entries, limit }: JournalListProperties): JSX.Element {
  const shown = entries.slice(0, limit);
  if (shown.length === 0) return <p className="ad-empty sub">Записей пока нет.</p>;
  return (
    <ul className="ad-log">
      {shown.map((entry) => (
        <li key={entry.id}>
          <span>
            {/* The same "who: what" that the checks read: the bold word leads the phrase. */}
            <Who entry={entry} />: {entry.what}
          </span>
          <span className="sub small">{entry.at}</span>
        </li>
      ))}
    </ul>
  );
}
