import type { AgentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ComputerSettings } from "../computer/computer-settings.tsx";
import { Box } from "../kit/bits.tsx";
import { FieldRow, RowButton } from "../kit/row.tsx";
import { RepresentPanel } from "../representative/represent-panel.tsx";
import { AgentTools } from "../settings/mcp/agent-tools.tsx";
import { AgentBannerRow, AgentHeader } from "./agent-identity.tsx";
import type { AgentTab } from "./agent-tabs.tsx";
import { DelegatesSettings } from "./delegates-settings.tsx";
import { DeleteAgent } from "./delete-agent.tsx";
import { EffortRows } from "./effort-picker.tsx";
import type { AgentForm } from "./form.ts";
import { InitiativePanel } from "./initiative-panel.tsx";
import { InstructionHistory } from "./instruction-history.tsx";
import { ModelRows } from "./model-picker.tsx";
import { PersonalSettings } from "./personal-settings.tsx";
import { PresencePanel } from "./presence-panel.tsx";

type FieldsProps = {
  detail: AgentDetail;
  form: AgentForm;
  update: (patch: Partial<AgentForm>) => void;
};

const fields = [
  { key: "name", max: 64 },
  { key: "title", max: 40 },
  { key: "description", max: 120 },
] as const;

function ProfilePanel({ detail, form, update }: FieldsProps) {
  const { t } = useTranslation("agents");
  return (
    <>
      <AgentHeader detail={detail} />
      <Box>
        {fields.map(({ key, max }) => (
          <FieldRow
            key={key}
            title={t(`profile.${key}`)}
            htmlFor={`agent-edit-${key}`}
          >
            <input
              id={`agent-edit-${key}`}
              value={form[key]}
              maxLength={max}
              autoComplete="off"
              onChange={(event) => update({ [key]: event.target.value })}
            />
          </FieldRow>
        ))}
        <AgentBannerRow agentId={detail.id} />
      </Box>
      <DeleteAgent detail={detail} />
    </>
  );
}

function InstructionsPanel({ detail, form, update }: FieldsProps) {
  const { t } = useTranslation("agents");
  const navigate = useNavigate();
  return (
    <div>
      <label htmlFor="agent-edit-body" className="m-lb">
        {t("instructions.label")}
      </label>
      <textarea
        id="agent-edit-body"
        value={form.body}
        onChange={(event) => update({ body: event.target.value })}
        maxLength={20000}
        rows={18}
        className="m-fld m-gta min-h-[60vh]! py-3!"
      />
      <h3 className="m-sub">{t("instructions.help")}</h3>
      <Box>
        <InstructionHistory
          agentId={detail.id}
          onPick={(body) => update({ body })}
        />
        <RowButton
          title={t("instructions.page")}
          text={t("instructions.pageHint")}
          onClick={() =>
            void navigate({
              to: "/agents/$agentId/page",
              params: { agentId: detail.id },
            })
          }
        />
      </Box>
    </div>
  );
}

/** What one tab holds, the memory, the library and the cat aside. */
export function TabPanel(props: FieldsProps & { tab: AgentTab }) {
  const { tab, detail, form, update } = props;
  const { personal } = detail;
  if (tab === "tools")
    return (
      <>
        <AgentTools workspaceId={detail.workspaceId} agentId={detail.id} />
        <DelegatesSettings detail={detail} />
      </>
    );
  if (tab === "computer")
    return (
      <ComputerSettings
        agentId={detail.id}
        agentName={detail.file.header.name}
      />
    );
  if (tab === "answers")
    return (
      <>
        {personal ? (
          <PersonalSettings detail={{ ...detail, personal }} />
        ) : null}
        <PresencePanel form={form} update={update} />
      </>
    );
  if (tab === "represent") return <RepresentPanel detail={detail} />;
  if (tab === "initiative")
    return <InitiativePanel detail={detail} form={form} update={update} />;
  if (tab === "model")
    return (
      <Box>
        <ModelRows
          workspaceId={detail.workspaceId}
          provider={form.provider}
          model={form.model}
          onChange={update}
        />
        <EffortRows
          effort={form.effort}
          effortMax={form.effortMax}
          onChange={update}
        />
      </Box>
    );
  if (tab === "instructions") return <InstructionsPanel {...props} />;
  return <ProfilePanel {...props} />;
}
