import type { RepresentReport } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { Face, SpaceTile } from "../shell/faces.tsx";
import { AskReport } from "./ask-report.tsx";
import { RepresentInvite } from "./invite.tsx";
import { useRepresentReport } from "./queries.ts";
import { ReportLine } from "./report-item.tsx";

type Space = RepresentReport["spaces"][number];
type Agent = NonNullable<ReturnType<typeof useAgent>>;

function useAgent(agentId: string | null | undefined) {
  return useAgents().data?.agents.find((one) => one.id === agentId);
}

const waitsIn = (space: Space) =>
  space.items.filter((item) => item.status === "asks").length;

/** Its one sentence: who still waits for the reader, and where. */
function useSaid(spaces: Space[]): string {
  const { t } = useTranslation("dms");
  if (spaces.length === 0) return t("report.noSpace");
  if (spaces.every((space) => space.readAt === null)) return t("report.first");
  const count = spaces.reduce((sum, space) => sum + waitsIn(space), 0);
  if (count === 0) return t("report.calm");
  const only = spaces.filter((space) => waitsIn(space) > 0);
  return only.length === 1
    ? t("report.waitsIn", { count, space: only[0]?.name })
    : t("report.waits", { count });
}

function SpacePart({ space, agent }: { space: Space; agent: Agent }) {
  const { t } = useTranslation("agents");
  if (space.items.length === 0) return null;
  return (
    <div className="m-rws">
      <div className="m-flx">
        <SpaceTile space={{ ...space, id: space.workspaceId }} size={26} />
        <span className="m-gr">{space.name}</span>
        <small>{t(`represent.levels.${space.level}`)}</small>
      </div>
      {space.items.map((item) => (
        <ReportLine key={item.id} item={item} agent={agent} />
      ))}
    </div>
  );
}

/** Its Today already says what waits: nothing else may claim all is settled. */
export function useReportsIn(workspaceId: string): boolean {
  return useRepresentReport().data?.homeWorkspaceId === workspaceId;
}

/**
 * What the agent that represents the reader tells them of all their spaces, in
 * the Today of its home, and nowhere else.
 */
export function ReportCard({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("dms");
  const report = useRepresentReport().data;
  const agent = useAgent(report?.agentId);
  const spaces = report?.spaces ?? [];
  const said = useSaid(spaces);
  if (report?.agentId === null)
    return <RepresentInvite workspaceId={workspaceId} />;
  if (!agent || report?.homeWorkspaceId !== workspaceId) return null;
  return (
    <section
      className="m-rpt"
      style={skin({ h: agent.appearance.hue })}
      aria-label={t("report.label", { name: agent.name })}
    >
      <Dither />
      <div className="m-rh">
        <Face who={agent} size={48} />
        <span className="m-gr">
          <h3>{t("report.title")}</h3>
          <p>{t("report.follows", { count: spaces.length })}</p>
        </span>
        <Link
          to="/agents/$agentId"
          params={{ agentId: agent.id }}
          search={{ tab: "represent" }}
          className="m-round"
          aria-label={t("report.settings")}
        >
          <Icon name="gear" />
        </Link>
      </div>
      <p className="m-rsay">{said}</p>
      {spaces.map((space) => (
        <SpacePart key={space.workspaceId} space={space} agent={agent} />
      ))}
      {spaces.length > 0 ? <AskReport name={agent.name} /> : null}
    </section>
  );
}
