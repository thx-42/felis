import type { AgentDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { ComputerSettings } from "../computer/computer-settings.tsx";
import { AgentTools } from "../settings/mcp/agent-tools.tsx";
import { Field } from "./agent-identity.tsx";
import type { AgentTab } from "./agent-tabs.tsx";
import { DelegatesSettings } from "./delegates-settings.tsx";
import { DeleteAgent } from "./delete-agent.tsx";
import { EffortPicker } from "./effort-picker.tsx";
import type { AgentForm } from "./form.ts";
import { IdleReviewPicker } from "./idle-review-picker.tsx";
import { ModelPicker } from "./model-picker.tsx";
import { PersonalSettings } from "./personal-settings.tsx";

type FieldsProps = {
  detail: AgentDetail;
  form: AgentForm;
  update: (patch: Partial<AgentForm>) => void;
};

function ProfilePanel({ detail, form, update }: FieldsProps) {
  const { t } = useTranslation("agents");
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          id="agent-edit-name"
          label={t("profile.name")}
          value={form.name}
          onChange={(name) => update({ name })}
          maxLength={64}
        />
        <Field
          id="agent-edit-title"
          label={t("profile.title")}
          value={form.title}
          onChange={(title) => update({ title })}
          maxLength={40}
        />
      </div>
      <Field
        id="agent-edit-description"
        label={t("profile.description")}
        value={form.description}
        onChange={(description) => update({ description })}
        maxLength={120}
      />
      <IdleReviewPicker
        value={form.idleReview}
        onChange={(idleReview) => update({ idleReview })}
      />
      <PersonalSettings detail={detail} />
      <DeleteAgent detail={detail} />
    </>
  );
}

function ModelPanel({ detail, form, update }: FieldsProps) {
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <ModelPicker
          workspaceId={detail.workspaceId}
          provider={form.provider}
          model={form.model}
          onChange={update}
        />
      </div>
      <EffortPicker
        effort={form.effort}
        effortMax={form.effortMax}
        onChange={update}
      />
    </>
  );
}

function InstructionsPanel({ form, update }: FieldsProps) {
  const { t } = useTranslation("agents");
  return (
    <div className="field">
      <label htmlFor="agent-edit-body" className="label">
        {t("instructions.label")}
      </label>
      <textarea
        id="agent-edit-body"
        value={form.body}
        onChange={(event) => update({ body: event.target.value })}
        maxLength={20000}
        rows={22}
        className="textarea mono text-sm"
      />
    </div>
  );
}

/** What one tab shows, in the left column. */
export function TabPanel(props: FieldsProps & { tab: AgentTab }) {
  const { tab, detail } = props;
  if (tab === "tools") {
    return (
      <div className="flex flex-col gap-6">
        <AgentTools workspaceId={detail.workspaceId} agentId={detail.id} />
        <DelegatesSettings detail={detail} />
      </div>
    );
  }
  if (tab === "computer") {
    return (
      <ComputerSettings
        agentId={detail.id}
        agentName={detail.file.header.name}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {tab === "profile" ? <ProfilePanel {...props} /> : null}
      {tab === "model" ? <ModelPanel {...props} /> : null}
      {tab === "instructions" ? <InstructionsPanel {...props} /> : null}
    </div>
  );
}
