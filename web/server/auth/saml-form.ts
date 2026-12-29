const KB = 1024;
const LIMIT_KB = 256;
const MAX_BYTES = LIMIT_KB * KB;
const FORM = "application/x-www-form-urlencoded";

/**
Counts the bytes that arrive: the declared length may be absent or wrong.
*/
async function readLimited(body: ReadableStream<Uint8Array>): Promise<string | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
The fields of a form; none when the request is not a form or is too long.
*/
export async function readForm(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  const body = type === FORM ? request.body : null;
  const text = body === null ? null : await readLimited(body);
  return new URLSearchParams(text ?? "");
}

/**
The answer of the provider from the form the browser sends, or null when the form is not one.
*/
export async function readSamlForm(request: Request): Promise<string | null> {
  const form = await readForm(request);
  const [answer, ...others] = form.getAll("SAMLResponse");
  return answer === undefined || answer === "" || others.length > 0 ? null : answer;
}
