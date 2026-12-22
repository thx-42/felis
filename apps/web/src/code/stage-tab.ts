import type { ProjectSession } from "@felis/shared";
import { useState } from "react";

export type StageTab = "preview" | "changes" | "files" | "terminal";

/**
 * What the right side shows of itself: the page while the agent works on it,
 * the changes once there is something to read. A conversation in a branch of
 * its own shows its changes throughout: the page is the project's own folder,
 * where none of its work is yet.
 */
export function defaultTab(session: ProjectSession | undefined): StageTab {
  if (session === undefined) return "preview";
  const works = session.state === "active" && session.activity === "working";
  return works && session.branch === null ? "preview" : "changes";
}

/** The tab shown, and those shown before: they keep their page and their shell. */
export function useStageTab(session: ProjectSession | undefined) {
  // Once the person has chosen, felis no longer changes the tab.
  const [chosen, setChosen] = useState<StageTab | undefined>(undefined);
  const [seen, setSeen] = useState<ReadonlySet<StageTab>>(new Set());
  const shown = chosen ?? defaultTab(session);
  if (!seen.has(shown)) setSeen(new Set([...seen, shown]));
  return { shown, seen, choose: setChosen };
}
