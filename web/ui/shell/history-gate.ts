/**
The first listener of "back" and "forward" in the application. The browser calls the listeners of the window
in the order they were added, so a screen that has to hear a step before the router does cannot add its own:
this one is added before the router's and passes the step to whichever screen is holding the history.
*/
type Holder = (event: PopStateEvent) => void;

const holders = new Set<Holder>();

function pass(event: PopStateEvent): void {
  for (const holder of holders) holder(event);
}

/**
Called before hydration, by instrumentation-client.ts.
*/
export function watchHistory(): void {
  globalThis.addEventListener("popstate", pass, { capture: true });
}

/**
Returns the release.
*/
export function holdHistory(holder: Holder): () => void {
  holders.add(holder);
  return () => {
    holders.delete(holder);
  };
}
