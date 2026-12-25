import type { Provider, SessionResponder } from "@felis/shared";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BrandLogo } from "../models/brand-logo.tsx";
import { ModelIcon } from "../models/model-label.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { type MenuOption, MenuSelect } from "../ui/menu-select.tsx";

const efforts = ["low", "medium", "high", "xhigh"] as const;
type Effort = (typeof efforts)[number];

/** Who answers, as it is being chosen: a model may be missing until its list is read. */
export type ResponderDraft =
  | { kind: "agent" }
  | { kind: "model"; provider: string; model: string; effort?: Effort };

export const agentDraft: ResponderDraft = { kind: "agent" };

export function draftOf(responder: SessionResponder): ResponderDraft {
  return responder.kind === "agent"
    ? agentDraft
    : {
        kind: "model",
        provider: responder.provider,
        model: responder.model,
        ...(responder.effort === undefined ? {} : { effort: responder.effort }),
      };
}

/** What can be sent: an agent, or a model once it is known. */
export function responderOf(
  draft: ResponderDraft,
): SessionResponder | undefined {
  if (draft.kind === "agent") return draft;
  if (draft.model === "") return undefined;
  return {
    kind: "model",
    provider: draft.provider,
    model: draft.model,
    ...(draft.effort === undefined ? {} : { effort: draft.effort }),
  };
}

const AGENT = "agent";

function providerOption(entry: Provider): MenuOption {
  const { brand, label } = providerBrand(entry.preset);
  const named = [entry.preset, label].includes(entry.name);
  return {
    id: entry.name,
    label: named ? label : `${label} · ${entry.name}`,
    icon: brand === null ? undefined : <BrandLogo brand={brand} />,
  };
}

type ModelDraft = Extract<ResponderDraft, { kind: "model" }>;

/** The model of the provider, and how hard it thinks. */
function ModelMenus({
  value,
  models,
  disabled,
  onChange,
}: {
  value: ModelDraft;
  models: readonly string[];
  disabled: boolean;
  onChange: (next: ResponderDraft) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <>
      <span className="m-pkr">
        <MenuSelect
          label={t("code.who.modelLabel")}
          disabled={disabled}
          className="m-code-pick"
          value={value.model}
          options={models.map((id) => ({
            id,
            label: prettyModel(id),
            icon: <ModelIcon model={id} />,
          }))}
          onChange={(id) => onChange({ ...value, model: id })}
        />
      </span>
      <span className="m-pkr">
        <MenuSelect
          label={t("code.who.effort")}
          heading={t("code.who.effort")}
          disabled={disabled}
          className="m-code-pick"
          value={value.effort ?? ""}
          options={[
            { id: "", label: t("code.who.effortNone") },
            ...efforts.map((level) => ({
              id: level,
              label: t(`code.who.effortLevels.${level}`),
            })),
          ]}
          onChange={(id) => {
            const { effort: _drop, ...rest } = value;
            onChange(
              efforts.includes(id as Effort)
                ? { ...rest, effort: id as Effort }
                : rest,
            );
          }}
        />
      </span>
    </>
  );
}

/**
 * Under the input of a code conversation: an agent, which has nothing to set,
 * or one of the connected providers (Claude Code, Codex, OpenCode…) with its
 * model and how hard it thinks (D-222).
 */
export function ResponderPicker({
  workspaceId,
  agentName,
  value,
  onChange,
  disabled = false,
}: {
  workspaceId: string;
  agentName: string;
  value: ResponderDraft;
  onChange: (next: ResponderDraft) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("projects");
  const providers = (useProviders(workspaceId).data ?? []).filter(
    (entry) => providerBrand(entry.preset).label !== "ElevenLabs",
  );
  const chosen =
    value.kind === "model"
      ? providers.find((entry) => entry.name === value.provider)
      : undefined;
  const models = useModels(chosen?.id).data?.models ?? [];
  // A provider just picked: its first model, until the human picks another.
  useEffect(() => {
    const [first] = models;
    if (value.kind === "model" && value.model === "" && first !== undefined) {
      onChange({ ...value, model: first });
    }
  }, [models, value, onChange]);
  const who: MenuOption[] = [
    { id: AGENT, label: agentName || t("code.who.agent") },
    ...providers.map(providerOption),
  ];
  return (
    <>
      <span className="m-pkr">
        <MenuSelect
          label={t("code.who.title")}
          heading={t("code.who.title")}
          disabled={disabled}
          className="m-code-pick"
          value={value.kind === "agent" ? AGENT : value.provider}
          options={who}
          onChange={(id) =>
            onChange(
              id === AGENT
                ? agentDraft
                : {
                    kind: "model",
                    provider: id,
                    model: "",
                    ...(value.kind === "model" && value.effort !== undefined
                      ? { effort: value.effort }
                      : {}),
                  },
            )
          }
        />
      </span>
      {value.kind === "model" ? (
        <ModelMenus
          value={value}
          models={models}
          disabled={disabled}
          onChange={onChange}
        />
      ) : null}
    </>
  );
}
