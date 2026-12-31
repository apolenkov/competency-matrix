import "./shell.css";

import type { JSX } from "react";

export interface SaveBarProperties {
  /**
  What is being edited.
  */
  readonly what: string;
  readonly isBusy: boolean;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

/**
The bar at the bottom while something is edited in place.
*/
export function SaveBar({ what, isBusy, onSave, onCancel }: SaveBarProperties): JSX.Element {
  return (
    <div className="sbar" role="region" aria-label="Сохранение">
      <div className="sbw">
        <span>{what}</span>
        <button type="button" className="btn p" disabled={isBusy} onClick={onSave}>
          Сохранить
        </button>
        <button type="button" className="btn" disabled={isBusy} onClick={onCancel}>
          Отмена
        </button>
      </div>
    </div>
  );
}
