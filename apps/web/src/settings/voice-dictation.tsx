import {
  type DictationEngine,
  type LocalDictationModel,
  localDictationModelSchema,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { ProvidersLink } from "../manage/settings-link.tsx";
import type { VoiceSource } from "../voice/voice-api.ts";
import { phoneVoice } from "../voice/voice-bridge.ts";
import { useVoiceSettings } from "../voice/voice-settings.ts";
import { GroupHead } from "./kit.tsx";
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
    <Box>
      <Row
        title={t("voice.dictate.shortcut")}
        text={t("voice.dictate.sendHint", { key })}
        aside={<span className="kbd">{key}</span>}
      />
    </Box>
  );
}

/** On a phone: whether what is dictated waits to be read again. */
function SendAtOnce() {
  const { t } = useTranslation("settings");
  const [settings, update] = useVoiceSettings();
  return (
    <Box>
      <Row
        title={t("voice.dictate.sendAtOnce")}
        text={t("voice.dictate.sendAtOnceHint")}
        aside={
          <Switch
            label={t("voice.dictate.sendAtOnce")}
            checked={settings.sendDictation}
            onChange={(sendDictation) => update({ sendDictation })}
          />
        }
      />
    </Box>
  );
}

/** A link to Réglages › Fournisseurs, where ElevenLabs and OpenAI are added. */
export function AddProviderHint() {
  const { t } = useTranslation("settings");
  return (
    <p className="m-none">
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
    <section>
      <GroupHead title={t("voice.dictate.title")} />
      <div className="m-box">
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
        {sources.length === 0 ? <AddProviderHint /> : null}
      </div>
      {control?.error ? (
        <p role="alert" className="m-err">
          {control.error}
        </p>
      ) : null}
      {control === undefined || onPhone ? null : <ShortcutRow />}
      {onPhone ? <SendAtOnce /> : null}
    </section>
  );
}
