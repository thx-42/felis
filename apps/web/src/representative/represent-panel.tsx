import {
  type AgentDetail,
  type Representative,
  type RepresentLevel,
  reportRhythmSchema,
  representLevelSchema,
} from "@felis/shared";
import { type CSSProperties, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { hueOf, skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Face, SpaceTile } from "../shell/faces.tsx";
import { Select } from "../ui/select.tsx";
import {
  useRepresentative,
  useRepresentHistory,
  useSetLevel,
  useSetRepresentative,
} from "./queries.ts";
import { ReportLine } from "./report-item.tsx";

const levels = representLevelSchema.options;

/** Four steps, from nothing to replying alone, and what the chosen one means. */
function LevelPicker({
  place,
  agentName,
}: {
  place: Representative["places"][number];
  agentName: string;
}) {
  const { t } = useTranslation("agents");
  const owner = useMe().data?.user?.displayName ?? "";
  const set = useSetLevel();
  // Shown at once, and put back if the server refuses.
  const level = set.isPending ? set.variables.level : place.level;
  const at = levels.indexOf(level);
  const choose = (next: RepresentLevel) =>
    set.mutate({ workspaceId: place.workspaceId, level: next });
  const line = { "--p": `${(at / (levels.length - 1)) * 100}%` };
  return (
    <div className="m-pan" style={skin({ h: hueOf(place.color) })}>
      <div className="m-flx">
        <SpaceTile space={{ ...place, id: place.workspaceId }} size={34} />
        <b className="m-gr">{place.name}</b>
      </div>
      <fieldset
        className="m-lvl"
        style={line as CSSProperties}
        aria-label={t("represent.levelsIn", { space: place.name })}
      >
        {levels.map((one, index) => (
          <button
            key={one}
            type="button"
            aria-pressed={one === level}
            className={cn(index < at && "m-f", one === level && "m-on")}
            onClick={() => choose(one)}
          >
            <i>{one === level ? <Icon name="ok" /> : null}</i>
            {t(`represent.levels.${one}`)}
          </button>
        ))}
      </fieldset>
      <div className="m-lvx">
        {set.error ? (
          <span role="alert" className="text-danger">
            {errorText(set.error)}
          </span>
        ) : (
          t(`represent.means.${level}`, { agent: agentName, owner })
        )}
      </div>
    </div>
  );
}

/** Every reply that left with its signature, newest first. */
function History({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const [open, setOpen] = useState(false);
  const items = useRepresentHistory(open).data?.items;
  return (
    <Box>
      <RowButton
        title={t("represent.history")}
        expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open && items?.length === 0 ? (
        <Row title={t("represent.historyEmpty")} />
      ) : null}
      {open
        ? items?.map((item) => (
            <ReportLine key={item.id} item={item} agent={detail.file.header} />
          ))
        : null}
    </Box>
  );
}

/** What else it does in their place, each its own switch (D-429). */
function AlsoMay({
  agentId,
  settings,
}: {
  agentId: string;
  settings: Representative;
}) {
  const { t } = useTranslation("agents");
  const set = useSetRepresentative();
  return (
    <>
      <h3 className="m-sub">{t("represent.also")}</h3>
      <Box>
        <Row
          title={t("represent.agents")}
          text={set.error ? errorText(set.error) : t("represent.agentsText")}
          aside={
            <Switch
              label={t("represent.agents")}
              checked={settings.answersAgents}
              disabled={set.isPending}
              onChange={(answersAgents) =>
                set.mutate({ agentId, answersAgents })
              }
            />
          }
        />
        <Row
          title={t("represent.accepts")}
          text={t("represent.acceptsText")}
          aside={
            <Switch
              label={t("represent.accepts")}
              checked={settings.accepts}
              disabled={set.isPending}
              onChange={(accepts) => set.mutate({ agentId, accepts })}
            />
          }
        />
        <Row
          title={t("represent.computers")}
          text={t("represent.computersText")}
          aside={
            <Switch
              label={t("represent.computers")}
              checked={settings.computers}
              disabled={set.isPending}
              onChange={(computers) => set.mutate({ agentId, computers })}
            />
          }
        />
      </Box>
    </>
  );
}

/** How often it reports, and where that shows: in its home, nowhere else. */
function Rhythm({
  detail,
  settings,
}: {
  detail: AgentDetail;
  settings: Representative;
}) {
  const { t } = useTranslation("agents");
  const set = useSetRepresentative();
  const home = settings.places.find(
    (place) => place.workspaceId === detail.workspaceId,
  );
  const inToday = t("represent.inToday", { space: home?.name ?? "" });
  return (
    <>
      <h3 className="m-sub">{t("represent.report")}</h3>
      <Box>
        <Row
          title={inToday}
          text={set.error ? errorText(set.error) : t("represent.cost")}
          aside={
            <Select
              className="m-stsel"
              label={inToday}
              value={settings.rhythm}
              options={reportRhythmSchema.options.map((id) => ({
                id,
                label: t(`represent.rhythms.${id}`),
              }))}
              onChange={(id) =>
                set.mutate({
                  agentId: detail.id,
                  rhythm: reportRhythmSchema.parse(id),
                })
              }
            />
          }
        />
        <Row
          title={t("represent.alerts")}
          text={t("represent.alertsText")}
          aside={
            <Switch
              label={t("represent.alerts")}
              checked={settings.alerts}
              disabled={set.isPending}
              onChange={(alerts) => set.mutate({ agentId: detail.id, alerts })}
            />
          }
        />
      </Box>
    </>
  );
}

/** Its owner lets a personal agent stand for them, space by space (D-427). */
export function RepresentPanel({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const settings = useRepresentative().data;
  const set = useSetRepresentative();
  const { header } = detail.file;
  if (!settings) return null;
  const on = settings.agentId === detail.id;
  const another = settings.agentId !== null && !on;
  return (
    <>
      <Box>
        <Row
          lead={<Face who={header} size={40} />}
          title={t("represent.title", { name: header.name })}
          text={
            set.error ? (
              <span role="alert" className="text-danger">
                {errorText(set.error)}
              </span>
            ) : (
              t(another ? "represent.replaces" : "represent.sees")
            )
          }
          aside={
            <Switch
              label={t("represent.title", { name: header.name })}
              checked={on}
              disabled={set.isPending}
              onChange={(next) =>
                set.mutate({ agentId: next ? detail.id : null })
              }
            />
          }
        />
      </Box>
      {on ? (
        <>
          <h3 className="m-sub">{t("represent.spaces")}</h3>
          {settings.places.map((place) => (
            <LevelPicker
              key={place.workspaceId}
              place={place}
              agentName={header.name}
            />
          ))}
          <AlsoMay agentId={detail.id} settings={settings} />
          <Rhythm detail={detail} settings={settings} />
          <h3 className="m-sub">{t("represent.between")}</h3>
          <Box>
            <Row
              title={t("represent.learns")}
              text={t("represent.learnsText")}
            />
            <Row
              title={t("represent.others")}
              text={t("represent.othersText")}
            />
          </Box>
          <History detail={detail} />
        </>
      ) : null}
    </>
  );
}
