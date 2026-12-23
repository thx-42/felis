import {
  type DictationEngine,
  type LocalDictationModel,
  localDictationModelSchema,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { ProvidersLink } from "../manage/settings-link.tsx";
import type { VoiceSource } from "../voice/voice-api.ts";
import { phoneVoice } from "../voice/voice-bridge.ts";
import { useVoiceSettings } from "../voice/voice-settings.ts";
import { GroupHead } from "./kit.tsx";
import { SwitchLine } from "./switch-line.tsx";
import type { VoiceModelsControl } from "./use-voice-models.ts";
import {
  EngineRow,
  EngineSelect,
  ModelControls,
  megabytes,
} from "./voice-model-row.tsx";

type Choose = (engine: DictationEngine) => void;

function LocalRow({
  model,
  control,
  engine,
  choose,
}: {
  model: LocalDictationModel;
  control: VoiceModelsControl;
  engine: DictationEngine;
  choose: Choose;
}) {
  const { t } = useTranslation("settings");
  const state = control.models?.[model];
  const size = state !== undefined && "bytes" in state ? state.bytes : null;
  const line = t(`voice.dictate.lines.${model}`);
  return (
    <EngineRow
      group="dictation"
      name={t(`voice.dictate.names.${model}`)}
      description={
        size === null
          ? line
          : t("voice.withSize", { line, size: megabytes(size) })
      }
      chosen={engine.kind === "local" && engine.model === model}
      disabled={state?.state !== "installed"}
      onChoose={() => choose({ kind: "local", model })}
      aside={
        <ModelControls
          state={state}
          busy={control.busy}
          onInstall={() => {
            control.install(model);
            // Installed to be used: it takes the place of one that is not there.
            if (
              engine.kind === "local" &&
              control.models?.[engine.model]?.state !== "installed"
            ) {
              choose({ kind: "local", model });
            }
          }}
          onRemove={() => control.remove(model)}
        />
      }
    />
  );
}

function ApiRow({
  source,
  engine,
  choose,
}: {
  source: VoiceSource;
  engine: DictationEngine;
  choose: Choose;
}) {
  const { t } = useTranslation("settings");
  const chosen =
    engine.kind === "api" && engine.providerId === source.providerId;
  const model = chosen ? engine.model : (source.dictationModels[0] ?? "");
  const pick = (next: string) =>
    choose({
      kind: "api",
      workspaceId: source.workspaceId,
      providerId: source.providerId,
      model: next,
    });
  return (
    <EngineRow
      group="dictation"
      name={source.name}
      description={t("voice.byApi")}
      chosen={chosen}
      disabled={model === ""}
      onChoose={() => pick(model)}
    >
      {chosen ? (
        <EngineSelect
          label={t("voice.modelLabel")}
          value={model}
          options={source.dictationModels.map((id) => ({
            value: id,
            label: id,
          }))}
          onChange={pick}
        />
      ) : null}
    </EngineRow>
  );
}

function ShortcutRow() {
  const { t } = useTranslation("settings");
  const key = t("voice.dictate.shortcutKey");
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface px-3.5 py-3">
      <div className="flex items-center gap-3 text-sm">
        <span className="flex-1">{t("voice.dictate.shortcut")}</span>
        <span className="kbd">{key}</span>
      </div>
      <p className="t3 text-sm">{t("voice.dictate.sendHint", { key })}</p>
    </div>
  );
}

/** On a phone: whether what is dictated waits to be read again. */
function SendAtOnce() {
  const { t } = useTranslation("settings");
  const [settings, update] = useVoiceSettings();
  return (
    <div className="card p-4">
      <SwitchLine
        label={t("voice.dictate.sendAtOnce")}
        hint={t("voice.dictate.sendAtOnceHint")}
        on={settings.sendDictation}
        onChange={(sendDictation) => update({ sendDictation })}
      />
    </div>
  );
}

/** A link to Réglages › Fournisseurs, where ElevenLabs and OpenAI are added. */
export function AddProviderHint() {
  const { t } = useTranslation("settings");
  return (
    <p className="t3 text-sm">
      {t("voice.noProvider")}{" "}
      <ProvidersLink>{t("voice.providersLink")}</ProvidersLink>
    </p>
  );
}

/** Dictation: a model of this Mac, or a provider's API (D-197, D-200). */
export function DictationCard({
  control,
  sources,
  engine,
  choose,
}: {
  /** Undefined outside the Mac app: no model of this Mac then. */
  control: VoiceModelsControl | undefined;
  sources: VoiceSource[];
  engine: DictationEngine;
  choose: Choose;
}) {
  const { t } = useTranslation("settings");
  const onPhone = phoneVoice() !== undefined;
  // A phone names only the models it can run.
  const offered = localDictationModelSchema.options.filter(
    (model) => !onPhone || control?.models?.[model] !== undefined,
  );
  return (
    <section className="flex flex-col">
      <GroupHead title={t("voice.dictate.title")} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
          {control === undefined
            ? null
            : offered.map((model) => (
                <LocalRow
                  key={model}
                  model={model}
                  control={control}
                  engine={engine}
                  choose={choose}
                />
              ))}
          {sources.map((source) => (
            <ApiRow
              key={source.providerId}
              source={source}
              engine={engine}
              choose={choose}
            />
          ))}
          {sources.length === 0 ? (
            <div className="border-line border-t px-3.5 py-3 first:border-t-0">
              <AddProviderHint />
            </div>
          ) : null}
        </div>
        {control?.error ? (
          <p role="alert" className="text-danger text-sm">
            {control.error}
          </p>
        ) : null}
        {control === undefined || onPhone ? null : <ShortcutRow />}
        {onPhone ? <SendAtOnce /> : null}
      </div>
    </section>
  );
}
