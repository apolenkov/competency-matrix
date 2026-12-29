/**
The two requests behind one save of the card: first the card, then the reviewer.
*/
interface Requests<Api> {
  /**
  The card already answered and the form has not been edited since.
  */
  readonly pending?: string | undefined;
  /**
  Answers who checks the person once the card is written.
  */
  readonly saveCard: (api: Api) => Promise<string | null>;
  /**
  Null where nobody else was chosen.
  */
  readonly choose: ((api: Api, reviewerWas: string | null) => Promise<unknown>) | null;
}

export interface Sent {
  readonly isDone: boolean;
  /**
  Who the form has seen now: there when the card was taken and the reviewer was not. The empty string is nobody.
  */
  readonly reviewerWas?: string;
}

function reviewerId(pending: string | undefined): string | null {
  return pending === "" ? null : (pending ?? null);
}

export async function sendCard<Api>(
  didAct: (work: (api: Api) => Promise<unknown>) => Promise<boolean>,
  { saveCard, choose, pending }: Requests<Api>,
): Promise<Sent> {
  const answer = { saved: reviewerId(pending) };
  if (pending === undefined) {
    const isCardDone = await didAct(async (api) => {
      answer.saved = await saveCard(api);
    });
    if (!isCardDone) return { isDone: false };
  }
  if (choose === null) return { isDone: true };
  const { saved } = answer;
  const isDone = await didAct((api) => choose(api, saved));
  // The card is taken: a repeat is made over what it has left, not over what was seen before.
  return isDone ? { isDone } : { isDone, reviewerWas: saved ?? "" };
}
