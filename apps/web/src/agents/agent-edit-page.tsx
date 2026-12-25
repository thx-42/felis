import type { AgentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CatStudioPage } from "../avatar/cat-studio.tsx";
import { i18n } from "../i18n/i18n.ts";
import { useDesktop } from "../kit/device.ts";
import { ApiError } from "../lib/api.ts";
import { BackButton, SettingsFrame, SettingsPane } from "../manage/frame.tsx";
import { Face } from "../shell/faces.tsx";
import { SpacePage } from "../shell/space-page.tsx";
import { useWhere } from "../shell/where.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { MemoryPanel, PersonalLibraryPanel } from "./agent-personal-panels.tsx";
import { TabPanel } from "./agent-tab-panels.tsx";
import {
  type AgentTab,
  AgentTabList,
  visibleAgentTabs,
} from "./agent-tabs.tsx";
import { type AgentForm, buildUpdateInput } from "./form.ts";
import { parseUpdate, useAgent, useUpdateAgent } from "./queries.ts";

function initialForm(detail: AgentDetail): AgentForm {
  const { header } = detail.file;
  return {
    name: header.name,
    title: header.title ?? "",
    // Older files could hold several lines; the profile shows one.
    description: header.description.replace(/\s*\n\s*/g, " "),
    provider: header.provider,
    model: header.model,
    body: detail.file.body,
    appearance: header.appearance,
    effort: header.effort ?? "",
    effortMax: header.effortMax ?? "high",
    idleReview: header.idleReview ?? "discreet",
    initiativeWhen: header.initiativeWhen ?? null,
    quietNights: header.quietNights ?? false,
    memoryRoom: header.memoryRoom ?? "medium",
    statusShown: header.statusShown ?? "auto",
    statusNote: header.statusNote ?? "",
  };
}

/** What is typed on any tab, saved together from the bar. */
function useDraft(detail: AgentDetail) {
  const [form, setForm] = useState<AgentForm>(() => initialForm(detail));
  const [saved, setSaved] = useState(form);
  const [error, setError] = useState<string>();
  const mutation = useUpdateAgent(detail.id);
  return {
    form,
    saved,
    error,
    dirty: JSON.stringify(form) !== JSON.stringify(saved),
    saving: mutation.isPending,
    update(patch: Partial<AgentForm>) {
      setError(undefined);
      setForm((current) => ({ ...current, ...patch }));
    },
    reset() {
      setError(undefined);
      setForm(saved);
    },
    async save(patch: Partial<AgentForm> = {}): Promise<boolean> {
      setError(undefined);
      const wanted = { ...form, ...patch };
      const parsed = parseUpdate(buildUpdateInput(wanted));
      if (!parsed.success) {
        setError(i18n.t("agents:edit.invalid"));
        return false;
      }
      try {
        await mutation.mutateAsync(parsed.data);
        setSaved(wanted);
        return true;
      } catch (failure) {
        setError(
          failure instanceof ApiError
            ? failure.message
            : i18n.t("agents:edit.saveFailed"),
        );
        return false;
      }
    },
  };
}

function AgentContent({
  detail,
  draft,
  tab,
  note,
}: {
  detail: AgentDetail;
  draft: ReturnType<typeof useDraft>;
  tab: AgentTab;
  note: string | undefined;
}) {
  const { form, update } = draft;
  if (tab === "memory")
    return <MemoryPanel detail={detail} form={form} update={update} />;
  if (tab === "library")
    return <PersonalLibraryPanel agentId={detail.id} note={note} />;
  return <TabPanel tab={tab} detail={detail} form={form} update={update} />;
}

/** The agent's cat, on the whole window; leaving without keeping it changes nothing. */
function AgentDressing({
  detail,
  draft,
  onBack,
}: {
  detail: AgentDetail;
  draft: ReturnType<typeof useDraft>;
  onBack: () => void;
}) {
  const { appearance } = draft.saved;
  const [look, setLook] = useState(draft.form.appearance);
  const { header } = detail.file;
  return (
    <CatStudioPage
      title={header.name}
      seed={header.handle}
      kind="agent"
      appearance={look}
      onChange={setLook}
      dirty={JSON.stringify(look) !== JSON.stringify(appearance)}
      saving={draft.saving}
      error={draft.error}
      onBack={onBack}
      onKeep={async () => {
        draft.update({ appearance: look });
        if (await draft.save({ appearance: look })) onBack();
      }}
    />
  );
}

type PageProps = { tab: AgentTab | undefined; note: string | undefined };

/** On a phone, the list of the agent's settings, then the one chosen. */
function AgentSettings({
  detail,
  tab,
  note,
}: PageProps & { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const { workspaceId } = useWhere();
  const desktop = useDesktop();
  const navigate = useNavigate();
  const draft = useDraft(detail);
  const { header } = detail.file;
  const personal = detail.personal !== undefined;
  const wanted = tab ?? "profile";
  const shown = visibleAgentTabs(personal).includes(wanted)
    ? wanted
    : "profile";
  const open = (next: AgentTab | undefined) =>
    void navigate({
      to: "/agents/$agentId",
      params: { agentId: detail.id },
      search: next ? { tab: next } : {},
      replace: true,
    });
  if (tab === "appearance")
    return (
      <AgentDressing
        detail={detail}
        draft={draft}
        onBack={() => open("profile")}
      />
    );
  const toAgents = () => void navigate({ to: "/agents" });
  return (
    <SettingsFrame
      workspaceId={workspaceId}
      label={t("tabs.settingsLabel")}
      title={header.name}
      open={tab !== undefined}
      above={<BackButton label={t("list.title")} onBack={toAgents} />}
      list={
        <>
          {desktop ? (
            <div className="m-row">
              <Face size={36} who={header} />
              <span className="m-tx">
                <b>{header.name}</b>
                <p>@{header.handle}</p>
              </span>
            </div>
          ) : null}
          <AgentTabList
            agentId={detail.id}
            personal={personal}
            current={tab !== undefined || desktop ? shown : undefined}
          />
        </>
      }
    >
      <SettingsPane
        title={t(`tabs.${shown}.label`)}
        back={desktop ? undefined : header.name}
        onBack={() => open(undefined)}
      >
        <AgentContent detail={detail} draft={draft} tab={shown} note={note} />
        <UnsavedBar
          dirty={draft.dirty}
          saving={draft.saving}
          error={draft.error}
          onReset={draft.reset}
          onSave={() => void draft.save()}
          // Its tabs share one draft: moving between them keeps it.
          stays={(next) => next.pathname === `/agents/${detail.id}`}
        />
      </SettingsPane>
    </SettingsFrame>
  );
}

export function AgentEditPage({
  agentId,
  ...props
}: PageProps & { agentId: string }) {
  const query = useAgent(agentId);
  const { workspaceId } = useWhere();
  const { t } = useTranslation(["agents", "common"]);
  if (query.data)
    return <AgentSettings key={query.data.id} detail={query.data} {...props} />;
  return (
    <SpacePage workspaceId={workspaceId ?? ""}>
      {query.isError ? (
        <p role="alert" className="m-err">
          {t("edit.notFound")}
        </p>
      ) : (
        <p className="m-emp">{t("common:loading")}</p>
      )}
    </SpacePage>
  );
}
