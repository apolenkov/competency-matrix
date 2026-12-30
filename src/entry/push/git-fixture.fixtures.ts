// Temporary repositories must never inherit the parent hook's worktree or index.
export function gitFixtureEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(Object.entries(source).filter(([name]) => !name.startsWith("GIT_"))),
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
}

export const FIXTURE_ENVIRONMENT: NodeJS.ProcessEnv = gitFixtureEnvironment(process.env);
