import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { Face } from "../shell/faces.tsx";
import { useMainAgent } from "../shell/use-main-agent.ts";
import { useRepresentative } from "./queries.ts";

const key = "felis.represent-invite";

/** Offered once, to someone with several spaces that nobody follows for them. */
export function RepresentInvite({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("dms");
  const [closed, setClosed] = useState(
    () => localStorage.getItem(key) === "closed",
  );
  const places = useRepresentative().data?.places ?? [];
  const agent = useMainAgent()?.agent;
  if (closed || places.length < 2 || !agent?.personal) return null;
  // Where its report will show, so that the choice leads back to it.
  if (agent.workspaceId !== workspaceId) return null;
  const close = () => {
    localStorage.setItem(key, "closed");
    setClosed(true);
  };
  return (
    <div className="m-rpt" style={skin({ h: agent.appearance.hue })}>
      <div className="m-rh">
        <Face who={agent} size={44} />
        <span className="m-gr">
          <h3>{t("report.invite", { name: agent.name })}</h3>
          <p>{t("report.inviteText")}</p>
        </span>
        <Link
          to="/agents/$agentId"
          params={{ agentId: agent.id }}
          search={{ tab: "represent" }}
          className="m-bt m-sm m-go no-underline"
        >
          {t("report.choose")}
        </Link>
        <button
          type="button"
          className="m-round"
          aria-label={t("report.notNow")}
          onClick={close}
        >
          <Icon name="x" />
        </button>
      </div>
    </div>
  );
}
