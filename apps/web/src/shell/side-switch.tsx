import { useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import {
  openFinder,
  toggleAgents,
  useSideView,
} from "../sessions/side-view.ts";

const key =
  "flex h-8 flex-none items-center rounded-sm border border-line bg-raised px-3 text-[13px] text-ink-2 hover:bg-hover hover:text-ink";

/** Beside the search: the conversation's sessions, and who is in it. */
export function SideSwitch() {
  const { t } = useTranslation("shell");
  const { agents } = useSideView();
  const path = useRouterState({ select: (state) => state.location.pathname });
  // Only a conversation has sessions and members.
  if (!/^\/w\/[^/]+\/t\//.test(path)) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => openFinder()}
        className={key}
      >
        {t("side.sessions")}
      </button>
      <button
        type="button"
        aria-pressed={agents}
        onClick={toggleAgents}
        className={cn(key, agents && "border-accent text-ink")}
      >
        {t("side.agents")}
      </button>
    </>
  );
}
