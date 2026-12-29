const NO_ANSWER = 0;

interface Reply {
  readonly status: number;
  readonly text: string;
}

/**
Sends a form in the background and tells the answer; the status zero means there was none.
*/
export async function askForm(
  path: string,
  fields: Readonly<Record<string, string>>,
): Promise<Reply> {
  try {
    const response = await fetch(path, { method: "POST", body: new URLSearchParams(fields) });
    return { status: response.status, text: await response.text() };
  } catch {
    return { status: NO_ANSWER, text: "" };
  }
}

export async function postForm(
  path: string,
  fields: Readonly<Record<string, string>>,
): Promise<number> {
  const { status } = await askForm(path, fields);
  return status;
}

export const DONE = 204;
export const OFFLINE = "Нет связи с сервером. Попробуйте ещё раз.";
