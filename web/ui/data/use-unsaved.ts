import { useEffect } from "react";

import type { SavingQueue } from "./saving-queue.ts";

/**
The browser asks before it closes a page with changes the server does not have yet; the retry stops with the screen.
*/
export function useUnsavedWarning(queue: SavingQueue): void {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent): void => {
      if (queue.hasUnsaved()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      queue.dispose();
    };
  }, [queue]);
}
