/**
Where a person goes after the sign-in: the page they have asked for. The address comes from outside, so one rule
here decides for the server and for the browser alike what may be followed.
*/

export const START_PAGE = "/";
export const SIGN_IN_PAGE = "/sign-in";

/**
The header in which the proxy tells the pages what address was opened. The proxy always writes it itself.
*/
export const OPENED_HEADER = "x-matrix-opened";

const LONGEST = 500;
/**
Plain segments only: no empty one, so no other host, and no escaped sign that somebody could read differently.
*/
const PAGE = /^(?:\/[\w.~-]+)+$/u;
const DOTS = /\/\.{1,2}(?:\/|$)/u;
const QUERY = /^[!-[\]-~]*$/u;
/**
An escaped control sign, a line break among them, however many times it is escaped.
*/
const CONTROL = /%(?:25)*(?:[01][\da-f]|7f)/iu;
/**
The way in and out, the calls and the inner files are no pages to return to.
*/
const NOT_PAGES = /^\/(?:auth(?:\/|$)|api(?:\/|$)|_next(?:\/|$)|sign-in)/iu;

function isPage(address: string): boolean {
  const mark = address.indexOf("?");
  const page = mark === -1 ? address : address.slice(0, mark);
  const query = mark === -1 ? "" : address.slice(mark + 1);
  const isPlain = PAGE.test(page) && !DOTS.test(page) && !NOT_PAGES.test(page);
  return isPlain && QUERY.test(query) && !CONTROL.test(query);
}

/**
The address when it is a page of this application, the start page for anything else.
*/
export function returnPath(address: unknown): string {
  const isKnown = typeof address === "string" && address.length <= LONGEST && isPage(address);
  return isKnown ? address : START_PAGE;
}

/**
Adds the page to return to; the start page needs no word.
*/
export function withReturn(path: string, address: unknown): string {
  const page = returnPath(address);
  if (page === START_PAGE) return path;
  return `${path}${path.includes("?") ? "&" : "?"}from=${encodeURIComponent(page)}`;
}

/**
Where any way of signing in leads. The sign-in page knows by then who has come, and checks what is open to them.
*/
export function afterSignIn(address: unknown): string {
  return returnPath(address) === START_PAGE ? START_PAGE : withReturn(SIGN_IN_PAGE, address);
}

/**
The sections that nobody sees without a sign-in.
*/
const SECTIONS = /^\/(?:admin|group|my)(?:\/|$)/u;

export function isBehindSignIn(page: string): boolean {
  return SECTIONS.test(page);
}

/**
What the person has opened, without the mark that Next.js adds to its own requests for page data.
*/
export function openedPath(page: string, query: string): string {
  const own = query
    .replace(/^\?/u, "")
    .split("&")
    .filter((part) => part !== "" && !part.startsWith("_rsc="))
    .join("&");
  return own === "" ? page : `${page}?${own}`;
}
