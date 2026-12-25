import { Trans, useTranslation } from "react-i18next";
import { Crown } from "../kit/crown.tsx";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { MemberFace } from "./agent-face.tsx";
import { listed } from "./crew.tsx";
import { groupHue } from "./group-hue.ts";
import { type Dragged, dragProps, useDropTarget } from "./org-drag.ts";
import type { Team } from "./team-shape.ts";

/** One group: its faces and who leads; an agent dropped on it joins. */
export function GroupCard({
  team: { group, agents },
  boss,
  onOpen,
  onDrop,
}: {
  team: Team;
  /** Whom it answers to, when the page does not already show it. */
  boss: string | undefined;
  onOpen: () => void;
  onDrop: (dragged: Dragged) => void;
}) {
  const { t } = useTranslation("rooms");
  const { over, targetProps } = useDropTarget(["agent", "group"], onDrop);
  const [chief, ...rest] = agents;
  return (
    <button
      type="button"
      className={cn("m-tm1", over && "m-over")}
      style={skin({ h: groupHue[group.color] })}
      onClick={onOpen}
      {...dragProps({ kind: "group", id: group.id })}
      {...targetProps}
    >
      <small>{group.name}</small>
      <span className="m-tmf">
        {agents.map((one) => (
          <span
            key={one.id}
            className={one === chief ? "m-chf" : undefined}
            {...dragProps({ kind: "agent", id: one.id })}
          >
            {one === chief ? <Crown /> : null}
            <MemberFace member={one} />
          </span>
        ))}
      </span>
      <span className="m-tmn">
        {chief ? (
          <Trans
            t={t}
            i18nKey={rest.length > 0 ? "team.leadsShort" : "team.aloneShort"}
            values={{
              chief: chief.displayName,
              others: listed(rest.map((one) => one.displayName)),
            }}
            components={{ b: <b /> }}
          />
        ) : (
          t("team.empty")
        )}
        {boss ? <p className="m-0">{t("team.under", { name: boss })}</p> : null}
      </span>
    </button>
  );
}
