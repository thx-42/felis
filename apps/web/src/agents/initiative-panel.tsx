import type { AgentDetail, AgentHierarchyView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { useHierarchies, useSaveHierarchy } from "../org/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import type { AgentForm } from "./form.ts";
import { IdleReviewPicker } from "./idle-review-picker.tsx";

const hourly = 60;
const fourADay = 360;

/** How often it wakes on its own; any other rhythm set in Team stays offered. */
function CheckIn({
  agentId,
  hierarchy,
}: {
  agentId: string;
  hierarchy: AgentHierarchyView;
}) {
  const { t, i18n } = useTranslation("agents");
  const save = useSaveHierarchy(agentId);
  const { lastWakeAt } = hierarchy;
  const minutes = hierarchy.heartbeat?.everyMinutes ?? 0;
  const own = ![0, hourly, fourADay].includes(minutes);
  const options = [
    { id: String(hourly), label: t("initiative.hourly") },
    { id: String(fourADay), label: t("initiative.fourADay") },
    ...(own
      ? [{ id: String(minutes), label: t("initiative.every", { minutes }) }]
      : []),
    { id: "0", label: t("initiative.never") },
  ];
  const last = lastWakeAt
    ? new Intl.DateTimeFormat(i18n.language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(lastWakeAt))
    : t("initiative.notYet");
  return (
    <>
      <h3 className="m-sub">{t("initiative.checkIn")}</h3>
      <Box>
        <Row
          title={t("initiative.wakes")}
          text={t("initiative.wakesHint")}
          aside={
            <Select
              className="m-stsel"
              label={t("initiative.wakes")}
              value={String(minutes)}
              options={options}
              onChange={(id) => {
                const everyMinutes = Number(id);
                save.mutate({
                  ...hierarchy,
                  heartbeat:
                    everyMinutes === 0
                      ? null
                      : { ...hierarchy.heartbeat, everyMinutes },
                });
              }}
            />
          }
        />
        {hierarchy.heartbeat ? (
          <Row
            title={t("initiative.lastWake")}
            aside={<span className="m-val">{last}</span>}
          />
        ) : null}
      </Box>
      {save.error ? (
        <p role="alert" className="m-formerr">
          {errorText(save.error)}
        </p>
      ) : null}
    </>
  );
}

/** What the agent starts without being asked, and when. */
export function InitiativePanel({
  detail,
  form,
  update,
}: {
  detail: AgentDetail;
  form: AgentForm;
  update: (patch: Partial<AgentForm>) => void;
}) {
  const { t } = useTranslation("agents");
  const hierarchy = useHierarchies([detail.id]).get(detail.id);
  return (
    <>
      <Box>
        <IdleReviewPicker
          value={form.idleReview}
          onChange={(idleReview) => update({ idleReview })}
        />
        {form.idleReview === "off" ? null : (
          <Row
            title={t("initiative.when")}
            aside={
              <Select
                className="m-stsel"
                label={t("initiative.when")}
                value={form.initiativeWhen ?? "calm"}
                options={(["calm", "morning", "evening"] as const).map(
                  (id) => ({ id, label: t(`initiative.${id}`) }),
                )}
                onChange={(id) =>
                  update({
                    initiativeWhen:
                      id === "morning" || id === "evening" ? id : null,
                  })
                }
              />
            }
          />
        )}
        <Row
          title={t("initiative.nights")}
          text={t("initiative.nightsHint")}
          aside={
            <Switch
              label={t("initiative.nights")}
              checked={form.quietNights}
              onChange={(quietNights) => update({ quietNights })}
            />
          }
        />
      </Box>
      {hierarchy ? <CheckIn agentId={detail.id} hierarchy={hierarchy} /> : null}
    </>
  );
}
