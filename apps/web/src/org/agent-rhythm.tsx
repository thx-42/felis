import type { AgentHierarchy, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "../kit/controls.tsx";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import { MemberFace } from "./agent-face.tsx";
import { pickClass, Setting } from "./agent-place.tsx";
import { useSaveHierarchy } from "./queries.ts";

type FieldsProps = {
  draft: AgentHierarchy;
  onDraft: (next: AgentHierarchy) => void;
  onKeep: () => void;
};

/** How often it looks around, and between which hours, in the space's time. */
function HeartbeatFields({ draft, onDraft, onKeep }: FieldsProps) {
  const { t } = useTranslation("rooms");
  const beat = draft.heartbeat;
  if (!beat) return null;
  return (
    <>
      <Setting name={t("org.every")}>
        <input
          type="number"
          min={5}
          max={1440}
          aria-label={t("org.every")}
          className="input w-24"
          value={beat.everyMinutes}
          onChange={(event) =>
            onDraft({
              ...draft,
              heartbeat: { ...beat, everyMinutes: Number(event.target.value) },
            })
          }
          onBlur={onKeep}
        />
      </Setting>
      <Setting name={t("team.hours")}>
        <span className="flex gap-2">
          {(["from", "to"] as const).map((key) => (
            <input
              key={key}
              type="time"
              aria-label={t(`org.${key}`)}
              className="input w-28"
              value={beat[key] ?? ""}
              onChange={(event) => {
                const { [key]: _old, ...rest } = beat;
                const { value } = event.target;
                onDraft({
                  ...draft,
                  heartbeat: value ? { ...rest, [key]: value } : rest,
                });
              }}
              onBlur={onKeep}
            />
          ))}
        </span>
      </Setting>
    </>
  );
}

/** Whom it calls in an emergency, and what it starts on its own. */
export function AgentRhythm({
  member,
  hierarchy,
  humans,
}: {
  member: SidebarMember;
  hierarchy: AgentHierarchy;
  humans: readonly SidebarMember[];
}) {
  const { t } = useTranslation("rooms");
  const [draft, setDraft] = useState(hierarchy);
  const save = useSaveHierarchy(member.agentId ?? "");
  const keep = (next: AgentHierarchy) => {
    setDraft(next);
    save.mutate(next);
  };
  return (
    <div className="m-box">
      <Setting name={t("org.directLine")} hint={t("team.directHint")}>
        <Select
          className={pickClass}
          label={t("org.directLine")}
          value={draft.directLine ?? ""}
          options={[
            { id: "", label: t("org.nobody") },
            ...humans.map((one) => ({
              id: one.handle,
              label: one.displayName,
              icon: <MemberFace member={one} size={24} />,
            })),
          ]}
          onChange={(id) => keep({ ...draft, directLine: id || null })}
        />
      </Setting>
      <Setting name={t("team.looks")} hint={t("team.looksHint")}>
        <Switch
          label={t("team.looks")}
          checked={draft.heartbeat !== null}
          onChange={(on) =>
            keep({ ...draft, heartbeat: on ? { everyMinutes: 30 } : null })
          }
        />
      </Setting>
      <HeartbeatFields
        draft={draft}
        onDraft={setDraft}
        onKeep={() => save.mutate(draft)}
      />
      <Setting name={t("org.launchGoals")}>
        <Switch
          label={t("org.launchGoals")}
          checked={draft.launchGoals}
          onChange={(launchGoals) => keep({ ...draft, launchGoals })}
        />
      </Setting>
      {save.error ? (
        <p role="alert" className="m-formerr">
          {errorText(save.error)}
        </p>
      ) : null}
    </div>
  );
}
