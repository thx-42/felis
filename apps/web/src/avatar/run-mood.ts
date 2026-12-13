import type { AgentAppearance, Run } from "@felis/shared";
import { useEffect, useState } from "react";

type Mood = AgentAppearance["mood"];

/** Thinking for this long, without a word or a tool, looks puzzled. */
const LONG_THINKING_MS = 20_000;

function useLongThinking(thinking: boolean): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    setLong(false);
    if (!thinking) return;
    const timer = setTimeout(() => setLong(true), LONG_THINKING_MS);
    return () => clearTimeout(timer);
  }, [thinking]);
  return long;
}

/**
 * The mood a cat shows while its run goes on: focused when thinking or using
 * a tool, puzzled when thinking for long, surprised when it waits for an
 * answer, sad when it failed. Undefined means the cat keeps its own mood.
 */
export function useRunMood(
  run: Pick<Run, "status" | "doing"> | undefined,
): Mood | undefined {
  const thinking = run?.status === "running" && (run.doing ?? null) === null;
  const long = useLongThinking(thinking);
  if (run === undefined) return undefined;
  switch (run.status) {
    case "waiting":
      return "surprised";
    case "error":
    case "interrupted":
      return "sad";
    case "running":
      if (run.doing === "writing") return undefined;
      return long ? "puzzled" : "focused";
    default:
      return undefined;
  }
}
