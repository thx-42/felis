import type { ProjectSession, SessionChange } from "@felis/shared";
import type { TFunction } from "i18next";
import { cn } from "../lib/cn.ts";

/** « +122 −31 », the real lines a conversation changed when Git could read them. */
export function SessionStats({
  change,
  className,
}: {
  change: SessionChange | undefined;
  className?: string | undefined;
}) {
  if (change === undefined || !change.measured) return null;
  return (
    <span className={cn("m-ad", className)}>
      <b className="m-plus">+{change.added}</b>{" "}
      <b className="m-mns">−{change.removed}</b>
    </span>
  );
}

/** Whether the lines are worth showing beside a conversation right now. */
export function statsFor(
  session: ProjectSession,
  change: SessionChange | undefined,
): SessionChange | undefined {
  if (session.state === "active" && session.activity === "working") {
    return undefined;
  }
  return change;
}

/** The state label, naming a known pull request before the generic active state. */
export function stateWithPullRequest(
  session: ProjectSession,
  change: SessionChange | undefined,
  t: TFunction<"projects">,
): string | undefined {
  if (session.state !== "active" || session.activity === "working") {
    return undefined;
  }
  if (change?.pullRequest == null) return undefined;
  return t("code.state.pullRequest", { n: change.pullRequest });
}
