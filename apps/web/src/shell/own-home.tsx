import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { AgentLink } from "../dms/agent-link.tsx";
import type { DmEntry } from "../dms/dm-list.ts";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { Dither, IconButton } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { StatusAlert } from "../status/status-alert.tsx";
import { UpdateButton } from "../updates/update-button.tsx";
import { AllSessions } from "./all-sessions.tsx";
import { Face } from "./faces.tsx";
import { PrivateTalks } from "./private-talks.tsx";
import { SpacePage } from "./space-page.tsx";

/** One's own agent, large: it follows its owner in every space. */
function MyAgent({ entry }: { entry: DmEntry }) {
  const { t } = useTranslation("shell");
  const { agent, dm } = entry;
  const said = dm?.threads[0]?.preview;
  return (
    <div className="m-mine" style={skin({ h: agent.appearance.hue })}>
      <Dither />
      <Face who={agent} size={104} />
      <div>
        <h2>{agent.name}</h2>
        <p className="m-lk">
          <Icon name="lock" />
          {t(agent.answersOthers ? "mine.shared" : "mine.only")}
        </p>
      </div>
      <p>{t("mine.follows")}</p>
      {said ? <p className="m-said">« {said} »</p> : null}
      <div className="m-two">
        <Link
          to="/agents/$agentId"
          params={{ agentId: agent.id }}
          search={{ tab: "memory" }}
          className="m-bt"
        >
          {t("mine.memory")}
        </Link>
        <AgentLink entry={entry} className="m-bt m-go" tour="dm">
          {t("mine.write")}
        </AgentLink>
      </div>
    </div>
  );
}

/** A phone's first screen in one's own space: one's agent, then the private talks. */
export function OwnHome({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["shell", "rooms"]);
  const newAgent = useNewAgent();
  const { mine, others } = useSpaceAgents(workspaceId);
  return (
    <SpacePage
      workspaceId={workspaceId}
      action={
        <IconButton
          name="pen"
          className="m-round"
          label={t("rooms:createMenu.agent")}
          onClick={() => newAgent(workspaceId)}
        />
      }
    >
      <PageHead title={t("rooms:spaces.mine")} />
      {mine === undefined ? null : <MyAgent entry={mine} />}
      <AllSessions workspaceId={workspaceId} />
      <PrivateTalks workspaceId={workspaceId} entries={others} />
      <StatusAlert workspaceId={workspaceId} />
      <UpdateButton />
    </SpacePage>
  );
}
