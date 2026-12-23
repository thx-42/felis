import {
  type AiSettings,
  type FixedEffort,
  fixedEffortSchema,
  type ModelChoice,
  type Provider,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelRows } from "../agents/model-picker.tsx";
import { useAgents } from "../agents/queries.ts";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { ModelIcon } from "../models/model-label.tsx";
import { prettyModel } from "../models/model-name.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { Face } from "../shell/faces.tsx";
import { Select } from "../ui/select.tsx";
import { useAiSettings, useSaveAiSettings } from "./ai-queries.ts";
import { errorText } from "./errors.ts";
import { accountName } from "./relay-section.tsx";
import { tokensText } from "./usage/format.ts";

type PartProps = {
  workspaceId: string;
  settings: AiSettings;
  disabled: boolean;
  onChange: (patch: Partial<AiSettings>) => void;
};

/** An account and a model, saved once both are chosen. */
function Choice({
  workspaceId,
  value,
  disabled,
  onChange,
}: {
  workspaceId: string;
  value: ModelChoice | null;
  disabled: boolean;
  onChange: (choice: ModelChoice) => void;
}) {
  const [draft, setDraft] = useState(value ?? { provider: "", model: "" });
  return (
    <fieldset disabled={disabled} className="contents">
      <ModelRows
        workspaceId={workspaceId}
        provider={draft.provider}
        model={draft.model}
        onChange={(patch) => {
          const next = { ...draft, ...patch };
          setDraft(next);
          if (next.provider && next.model) onChange(next);
        }}
      />
    </fieldset>
  );
}

function Defaults({ workspaceId, settings, disabled, onChange }: PartProps) {
  const { t } = useTranslation(["settings", "agents"]);
  const [other, setOther] = useState(settings.smallTasks !== null);
  const pickEffort = (id: string) =>
    onChange({
      defaultEffort: fixedEffortSchema.safeParse(id).data ?? null,
    });
  return (
    <>
      <Box title={t("models.defaults")}>
        <Row title={t("models.newAgents")} text={t("models.newAgentsHint")} />
        <Choice
          workspaceId={workspaceId}
          value={settings.defaultModel}
          disabled={disabled}
          onChange={(defaultModel) => onChange({ defaultModel })}
        />
        <Row
          title={t("models.effort")}
          aside={
            <Select
              className="m-stsel"
              label={t("models.effort")}
              value={settings.defaultEffort ?? ""}
              disabled={disabled}
              options={[
                { id: "", label: t("models.effortAuto") },
                ...fixedEffortSchema.options.map((id: FixedEffort) => ({
                  id,
                  label: t(`agents:effort.levels.${id}`),
                })),
              ]}
              onChange={pickEffort}
            />
          }
        />
      </Box>
      <Box title={t("models.small")}>
        <Row
          title={t("models.small")}
          text={t("models.smallHint")}
          aside={
            <Select
              className="m-stsel"
              label={t("models.small")}
              value={other ? "other" : "same"}
              disabled={disabled}
              options={(["same", "other"] as const).map((id) => ({
                id,
                label: t(`models.${id}`),
              }))}
              onChange={(id) => {
                setOther(id === "other");
                if (id === "same") onChange({ smallTasks: null });
              }}
            />
          }
        />
        {other ? (
          <Choice
            workspaceId={workspaceId}
            value={settings.smallTasks}
            disabled={disabled}
            onChange={(smallTasks) => onChange({ smallTasks })}
          />
        ) : null}
      </Box>
    </>
  );
}

function VisibleModels({
  provider,
  settings,
  disabled,
  onChange,
}: Omit<PartProps, "workspaceId"> & { provider: Provider }) {
  const models = useModels(provider.id).data?.models ?? [];
  const { hiddenModels } = settings;
  const isIt = (one: ModelChoice, model: string) =>
    one.provider === provider.name && one.model === model;
  if (models.length === 0) return null;
  return (
    <Box title={accountName(provider)}>
      {models.map((model) => (
        <Row
          key={model}
          lead={<ModelIcon model={model} />}
          title={prettyModel(model)}
          aside={
            <Switch
              label={prettyModel(model)}
              checked={!hiddenModels.some((one) => isIt(one, model))}
              disabled={disabled}
              onChange={(on) =>
                onChange({
                  hiddenModels: on
                    ? hiddenModels.filter((one) => !isIt(one, model))
                    : [...hiddenModels, { provider: provider.name, model }],
                })
              }
            />
          }
        />
      ))}
    </Box>
  );
}

const caps = { medium: 20_000_000, light: 5_000_000 } as const;

function AgentLimits({
  workspaceId,
  settings,
  disabled,
  used,
  onChange,
}: PartProps & { used: Readonly<Record<string, number>> }) {
  const { t } = useTranslation("settings");
  const agents = (useAgents().data?.agents ?? []).filter(
    (one) => one.workspaceId === workspaceId && !one.personal,
  );
  if (agents.length === 0) return null;
  const set = (id: string, cap: number) => {
    const { [id]: _old, ...rest } = settings.agentCaps;
    onChange({ agentCaps: cap === 0 ? rest : { ...rest, [id]: cap } });
  };
  return (
    <>
      <Box title={t("models.limits")}>
        {agents.map((agent) => {
          const cap = settings.agentCaps[agent.id] ?? 0;
          const usual = [0, caps.medium, caps.light] as number[];
          return (
            <Row
              key={agent.id}
              lead={<Face who={agent} size={36} />}
              title={agent.name}
              text={t("models.used", {
                tokens: tokensText(used[agent.id] ?? 0),
              })}
              aside={
                <Select
                  className="m-stsel"
                  label={agent.name}
                  value={String(cap)}
                  disabled={disabled}
                  options={[
                    { id: "0", label: t("models.free") },
                    { id: String(caps.medium), label: t("models.medium") },
                    { id: String(caps.light), label: t("models.light") },
                    ...(usual.includes(cap)
                      ? []
                      : [
                          {
                            id: String(cap),
                            label: t("models.custom", {
                              tokens: tokensText(cap),
                            }),
                          },
                        ]),
                  ]}
                  onChange={(id) => set(agent.id, Number(id))}
                />
              }
            />
          );
        })}
      </Box>
      <p className="m-hint2">{t("models.limitsHint")}</p>
    </>
  );
}

/** What agents think with by default, what the menus show, and how much each may use. */
export function ModelsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["settings", "common"]);
  const view = useAiSettings(workspaceId);
  const save = useSaveAiSettings(workspaceId);
  const providers = (useProviders(workspaceId).data ?? []).filter(
    (one) => one.preset !== "elevenlabs",
  );
  if (view.error)
    return (
      <p role="alert" className="m-err">
        {errorText(view.error)}
      </p>
    );
  if (!view.data) return <p className="m-emp">{t("common:loading")}</p>;
  const { settings, canEdit, usedByAgent } = view.data;
  const shared = {
    workspaceId,
    settings,
    disabled: !canEdit || save.isPending,
    onChange: (patch: Partial<AiSettings>) =>
      save.mutate({ ...settings, ...patch }),
  };
  return (
    <>
      {save.error ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
      <Defaults {...shared} />
      <AgentLimits {...shared} used={usedByAgent} />
      {providers.length === 0 ? null : (
        <section>
          <h3 className="m-sub">{t("models.visible")}</h3>
          <p className="m-hint2">{t("models.visibleHint")}</p>
          {providers.map((provider) => (
            <VisibleModels key={provider.id} {...shared} provider={provider} />
          ))}
        </section>
      )}
    </>
  );
}
