import { parseArgs } from "node:util";

export interface Arguments {
  input: string | undefined;
  output: string | undefined;
  isHelp: boolean;
  // Values of the option that may be given several times.
  repeated: string[];
}

const OPTIONS = {
  input: { type: "string" },
  output: { type: "string" },
  help: { type: "boolean" },
} as const;

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

// The command line of a book command; an unknown option is an error.
export function readArguments(repeatedName: "form" | "review"): Arguments {
  const { values } = parseArgs({
    options: { ...OPTIONS, [repeatedName]: { type: "string", multiple: true } },
  });
  const all: Record<string, unknown> = values;
  const repeated = all[repeatedName];
  return {
    input: textOf(values.input),
    output: textOf(values.output),
    isHelp: values.help === true,
    repeated: Array.isArray(repeated) ? repeated.map(String) : [],
  };
}
