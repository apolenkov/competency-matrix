import { randomUUID } from "node:crypto";
import { subscribe } from "node:diagnostics_channel";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

const HEADER = "x-forwarded-for";
const UNKNOWN = "unknown";
const IPV6 = 6;
const IPV6_GROUPS = 8;
const NETWORK_GROUPS = 4;
/**
Where an IPv4 address inside IPv6 begins, and how many digits each of its two groups has.
*/
const IPV4_START = 6;
const GROUP_DIGITS = 4;
const IPV4_INSIDE = "0:0:0:0:0:ffff";

// Next.js builds the start and the routes apart, so a module variable would not be the same in both.
const shared = globalThis as typeof globalThis & { matrixAddressMark?: string };

/**
With no proxy of ours in front the header can come only from the client, so before Next.js reads a request the
address of the connection takes its place. The mark is known to this process alone: the server listens a moment
before this runs, and a request of that moment still carries what the client wrote. A start that has failed
runs again at the next request; the mark is made once.
*/
export function markConnectionAddress(): void {
  if (shared.matrixAddressMark !== undefined) return;
  const mark = randomUUID();
  shared.matrixAddressMark = mark;
  subscribe("http.server.request.start", (message) => {
    const { request } = message as { readonly request: IncomingMessage };
    request.headers["x-forwarded-for"] = `${mark} ${request.socket.remoteAddress ?? ""}`;
  });
}

function connectionAddress(header: string): string {
  const [mark, address = ""] = header.split(" ", 2);
  return mark === shared.matrixAddressMark ? address : "";
}

/**
The eight groups of an IPv6 address, each without leading zeros. A URL writes any form of it in one way.
*/
function groupsOf(address: string): readonly string[] {
  const [withoutZone = ""] = address.split("%", 1);
  const written = new URL(`http://[${withoutZone}]`).hostname.slice(1, -1);
  const [head = [], tail = []] = written
    .split("::", 2)
    .map((part) => part.split(":").filter((group) => group !== ""));
  const zeros = Array.from({ length: IPV6_GROUPS - head.length - tail.length }, () => "0");
  return [...head, ...zeros, ...tail];
}

/**
One connection owns a whole /64 of IPv6 and may take a new address for every try, so the network is the place.
An IPv4 address inside IPv6 is the same place as the bare one.
*/
function placeOf(address: string): string {
  if (isIP(address) !== IPV6) return address;
  const groups = groupsOf(address);
  const last = groups.slice(IPV4_START).map((group) => group.padStart(GROUP_DIGITS, "0"));
  return groups.slice(0, IPV4_START).join(":") === IPV4_INSIDE
    ? Buffer.from(last.join(""), "hex").join(".")
    : `${groups.slice(0, NETWORK_GROUPS).join(":")}::/64`;
}

/**
Where a request comes from. Each proxy of ours adds the address it sees to the end of the list, so with N of
them the client stands at the place N from the end; everything before it the client wrote and is not believed.
Without proxies only the marked address of the connection counts. All that is not proved is one unknown place.
*/
export function clientAddress(request: Request, trustedProxies: number): string {
  const header = request.headers.get(HEADER) ?? "";
  const address =
    trustedProxies === 0
      ? connectionAddress(header)
      : (header.split(",").at(-trustedProxies)?.trim() ?? "");
  return isIP(address) === 0 ? UNKNOWN : placeOf(address);
}
