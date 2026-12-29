/**
Every value the browser has sent under this name: it may send more than one, and one of them may be planted.
*/
export function cookiesOf(request: Request, name: string): readonly string[] {
  const pairs = (request.headers.get("cookie") ?? "").split(";").map((pair) => pair.trim());
  return pairs
    .filter((pair) => pair.startsWith(`${name}=`))
    .map((pair) => pair.slice(name.length + 1));
}
