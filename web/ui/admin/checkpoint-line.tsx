import { type JSX } from "react";

interface Properties {
  readonly busy: boolean;
  readonly at: string | null;
  readonly incomplete: number;
  readonly count: number;
  readonly onSave: () => void;
}

export function CheckpointLine({ busy, at, incomplete, count, onSave }: Properties): JSX.Element {
  const warning = `Есть незаполненные листы: ${String(incomplete)}. В версии останутся пропуски.`;
  const last = at === null ? "" : `Последняя фиксация: ${at}. Всего версий: ${String(count)}.`;
  return (
    <div className="ad-period-line">
      <p>Итоги на момент нажатия сохраняются, а листы можно и дальше менять.</p>
      {incomplete > 0 && <p>{warning}</p>}
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={({ detail }) => {
          if (detail < 2) onSave();
        }}
      >
        Зафиксировать на дату
      </button>
      {count > 0 && last !== "" && <p role="status">{last}</p>}
    </div>
  );
}
