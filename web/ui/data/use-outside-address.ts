import { useSearchParams } from "next/navigation";
import { useState } from "react";

/**
Tells an address that came from outside from the ones a screen has written itself: the router
repeats those a moment later. Returns the way to name a written one.
*/
export function useOutsideAddress(adopt: (words: URLSearchParams) => void) {
  const words = useSearchParams();
  const address = words.toString();
  const [own, setOwn] = useState<readonly string[]>([address]);
  if (own.length > 1 && own.at(-1) === address) setOwn([address]);
  if (!own.includes(address)) {
    setOwn([address]);
    adopt(new URLSearchParams(address));
  }
  return (href: string): void => {
    setOwn((old) => [...old, href.split("?", 2)[1] ?? ""]);
  };
}
