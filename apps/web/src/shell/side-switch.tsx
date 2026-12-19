import { useTranslation } from "react-i18next";
import {
  openFinder,
  toggleAgents,
  useSideView,
} from "../sessions/side-view.ts";
import { Glyph } from "./glyphs.tsx";

export function SideSwitch() {
  const { t } = useTranslation("shell");
  const { agents } = useSideView();
  return (
    <div className="hidden items-center gap-1 md:flex">
      <button
        type="button"
        className="icon-btn"
        title={t("side.sessions")}
        aria-label={t("side.sessions")}
        aria-haspopup="dialog"
        onClick={() => openFinder()}
      >
        <Glyph name="history" className="size-5" />
      </button>
      <button
        type="button"
        className="icon-btn hidden aria-pressed:bg-hover lg:flex"
        title={t("side.agents")}
        aria-label={t("side.agents")}
        aria-pressed={agents}
        onClick={toggleAgents}
      >
        <Glyph name="agents" className="size-5" />
      </button>
    </div>
  );
}
