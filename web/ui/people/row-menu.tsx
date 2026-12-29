import Link from "next/link";
import type { JSX } from "react";

import type { PeopleListRow as Row } from "../../contract/people.ts";
import { analysisHref } from "../admin/model.ts";
import { SheetButton } from "../shell/bottom-sheet.tsx";

interface Properties {
  readonly row: Row;
  readonly isBusy: boolean;
  readonly onAsk: () => void;
}

function Ways({ row, isBusy, onAsk }: Properties): JSX.Element {
  return (
    <div className="pl-ways">
      {row.reviewId !== null && (
        <Link prefetch={false} href={analysisHref({ review: row.reviewId })}>
          Анализ
          <small>балл, роли и сравнение оценок</small>
        </Link>
      )}
      <Link prefetch={false} href={`/admin/person/${row.personId}`}>
        Изменить
        <small>карточка, лид, роль, права</small>
      </Link>
      <button type="button" className="danger" disabled={isBusy} onClick={onAsk}>
        Удалить
        <small>вернуть можно 30 дней</small>
      </button>
    </div>
  );
}

/**
What can be done with a person on a phone: one small button instead of a row of large ones.
*/
export function RowMenu({ row, isBusy, onAsk }: Properties): JSX.Element {
  return (
    <div className="pl-menu">
      <SheetButton label={`Действия: ${row.name}`} shape="more" title={row.name}>
        {(close) => (
          <Ways
            row={row}
            isBusy={isBusy}
            onAsk={() => {
              close();
              onAsk();
            }}
          />
        )}
      </SheetButton>
    </div>
  );
}
