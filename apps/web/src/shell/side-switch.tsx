import { useTranslation } from "react-i18next";
import { SessionButton } from "../sessions/session-button.tsx";
import {
  openFinder,
  toggleAgents,
  useSideView,
} from "../sessions/side-view.ts";

export function SideSwitch({ dm }: { dm: boolean }) {
  const { t } = useTranslation(["shell", "chat"]);
  const { agents } = useSideView();
  const hint = dm
    ? t(agents ? "side.hideProfile" : "side.showProfile")
    : t(agents ? "side.hideMembers" : "side.showMembers");
  return (
    <div className="hidden flex-none items-center gap-1 md:flex">
      <SessionButton
        icon="search"
        hint={t("chat:sessions.search")}
        aria-label={t("side.sessions")}
        aria-haspopup="dialog"
        onClick={() => openFinder()}
      />
      <SessionButton
        icon={dm ? "profile" : "people"}
        className="hidden lg:flex"
        hint={hint}
        aria-label={t("side.agents")}
        aria-pressed={agents}
        onClick={toggleAgents}
      />
    </div>
  );
}
