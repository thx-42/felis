import { agentStatusSchema } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { Select } from "../ui/select.tsx";
import type { AgentForm } from "./form.ts";

/** The status and the line others see beside the agent's name. */
export function PresencePanel({
  form,
  update,
}: {
  form: AgentForm;
  update: (patch: Partial<AgentForm>) => void;
}) {
  const { t } = useTranslation("agents");
  return (
    <>
      <h3 className="m-sub">{t("presence.title")}</h3>
      <Box>
        <Row
          title={t("presence.status")}
          text={t("presence.hint")}
          aside={
            <Select
              className="m-stsel"
              label={t("presence.status")}
              value={form.statusShown}
              options={agentStatusSchema.options.map((id) => ({
                id,
                label: t(`presence.${id}`),
              }))}
              onChange={(id) =>
                update({ statusShown: agentStatusSchema.parse(id) })
              }
            />
          }
        />
        <FieldRow title={t("presence.note")} htmlFor="agent-status-note">
          <input
            id="agent-status-note"
            value={form.statusNote}
            maxLength={80}
            autoComplete="off"
            placeholder={t("presence.notePlaceholder")}
            onChange={(event) => update({ statusNote: event.target.value })}
          />
        </FieldRow>
      </Box>
    </>
  );
}
