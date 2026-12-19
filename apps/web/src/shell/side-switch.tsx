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
        className="icon-btn size-8 flex-none gap-1 @3xl:h-11 @3xl:w-20 @3xl:flex-col @3xl:text-xs"
        title={t("side.sessions")}
        aria-label={t("side.sessions")}
        aria-haspopup="dialog"
        onClick={() => openFinder()}
      >
        <Glyph name="search" className="size-5" />
        <span className="hidden @3xl:block">{t("side.sessions")}</span>
      </button>
      <button
        type="button"
        className="icon-btn size-8 flex-none gap-1 @3xl:h-11 @3xl:w-20 @3xl:flex-col @3xl:text-xs hidden aria-pressed:bg-hover lg:flex"
        title={t("side.agents")}
        aria-label={t("side.agents")}
        aria-pressed={agents}
        onClick={toggleAgents}
      >
        <Glyph name="people" className="size-5" />
        <span className="hidden @3xl:block">{t("side.agents")}</span>
      </button>
    </div>
  );
}
