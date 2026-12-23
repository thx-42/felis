import { type ReadingEngine, supertonicSpeakers } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { macVoices, whenVoicesReady } from "../voice/read-aloud.ts";
import type { VoiceSource } from "../voice/voice-api.ts";
import { phoneVoice } from "../voice/voice-bridge.ts";
import type { VoiceModelsControl } from "./use-voice-models.ts";
import { AddProviderHint } from "./voice-dictation.tsx";
import {
  EngineRow,
  EngineSelect,
  ModelControls,
  megabytes,
} from "./voice-model-row.tsx";

type Choose = (engine: ReadingEngine) => void;

/** The Mac voices for the interface's language, once macOS has listed them. */
function useMacVoices(language: string): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    let live = true;
    void whenVoicesReady().then(() => {
      if (live) setVoices(macVoices(language));
    });
    return () => {
      live = false;
    };
  }, [language]);
  return voices;
}

function MacRow({ engine, choose }: { engine: ReadingEngine; choose: Choose }) {
  const { t, i18n } = useTranslation("settings");
  const voices = useMacVoices(i18n.language);
  const onPhone = phoneVoice() !== undefined;
  const chosen = engine.kind === "mac";
  const voiceURI = chosen ? engine.voiceURI : null;
  return (
    <EngineRow
      group="reading"
      name={t("voice.listen.mac")}
      description={
        onPhone ? t("voice.listen.phoneLine") : t("voice.listen.macLine")
      }
      chosen={chosen}
      disabled={false}
      onChoose={() => choose({ kind: "mac", voiceURI })}
    >
      {chosen && !onPhone ? (
        <EngineSelect
          label={t("voice.listen.voiceLabel")}
          value={voiceURI ?? ""}
          options={[
            { value: "", label: t("voice.listen.systemVoice") },
            ...voices.map((voice) => ({
              value: voice.voiceURI,
              label: voice.name,
            })),
          ]}
          onChange={(value) =>
            choose({ kind: "mac", voiceURI: value === "" ? null : value })
          }
        />
      ) : null}
    </EngineRow>
  );
}

function SupertonicRow({
  control,
  engine,
  choose,
}: {
  control: VoiceModelsControl;
  engine: ReadingEngine;
  choose: Choose;
}) {
  const { t } = useTranslation("settings");
  const state = control.models?.["supertonic-3"];
  const size = state !== undefined && "bytes" in state ? state.bytes : null;
  const line = t("voice.listen.supertonicLine");
  const chosen = engine.kind === "local";
  const speaker = chosen ? engine.speaker : 0;
  const pick = (next: number) =>
    choose({ kind: "local", model: "supertonic-3", speaker: next });
  return (
    <EngineRow
      group="reading"
      name={t("voice.listen.supertonic")}
      description={
        size === null
          ? line
          : t("voice.withSize", { line, size: megabytes(size) })
      }
      chosen={chosen}
      disabled={state?.state !== "installed"}
      onChoose={() => pick(speaker)}
      aside={
        <ModelControls
          state={state}
          busy={control.busy}
          onInstall={() => control.install("supertonic-3")}
          onRemove={() => control.remove("supertonic-3")}
        />
      }
    >
      {chosen ? (
        <EngineSelect
          label={t("voice.listen.voiceLabel")}
          value={String(speaker)}
          options={Array.from({ length: supertonicSpeakers }, (_, index) => ({
            value: String(index),
            label: t("voice.listen.numbered", { n: index + 1 }),
          }))}
          onChange={(value) => pick(Number(value))}
        />
      ) : null}
    </EngineRow>
  );
}

function ApiRow({
  source,
  engine,
  choose,
}: {
  source: VoiceSource;
  engine: ReadingEngine;
  choose: Choose;
}) {
  const { t } = useTranslation("settings");
  const chosen =
    engine.kind === "api" && engine.providerId === source.providerId;
  const model = chosen ? engine.model : (source.readingModels[0] ?? "");
  const voice = chosen ? engine.voice : (source.voices[0]?.id ?? "");
  const pick = (next: { model?: string; voice?: string }) =>
    choose({
      kind: "api",
      workspaceId: source.workspaceId,
      providerId: source.providerId,
      model: next.model ?? model,
      voice: next.voice ?? voice,
    });
  return (
    <EngineRow
      group="reading"
      name={source.name}
      description={t("voice.byApi")}
      chosen={chosen}
      disabled={model === "" || voice === ""}
      onChoose={() => pick({})}
    >
      {chosen ? (
        <>
          <EngineSelect
            label={t("voice.modelLabel")}
            value={model}
            options={source.readingModels.map((id) => ({
              value: id,
              label: id,
            }))}
            onChange={(next) => pick({ model: next })}
          />
          <EngineSelect
            label={t("voice.listen.voiceLabel")}
            value={voice}
            options={source.voices.map((item) => ({
              value: item.id,
              label: item.name,
            }))}
            onChange={(next) => pick({ voice: next })}
          />
        </>
      ) : null}
    </EngineRow>
  );
}

/** Who reads aloud: the Mac's voices, Supertonic 3, or a provider (D-197, D-200). */
export function ReadingEngines({
  control,
  sources,
  engine,
  choose,
}: {
  control: VoiceModelsControl | undefined;
  sources: VoiceSource[];
  engine: ReadingEngine;
  choose: Choose;
}) {
  return (
    <>
      {control === undefined ? null : (
        <>
          <MacRow engine={engine} choose={choose} />
          <SupertonicRow control={control} engine={engine} choose={choose} />
        </>
      )}
      {sources.map((source) => (
        <ApiRow
          key={source.providerId}
          source={source}
          engine={engine}
          choose={choose}
        />
      ))}
      {sources.length === 0 && control === undefined ? (
        <div className="border-line border-t px-3.5 py-3 first:border-t-0">
          <AddProviderHint />
        </div>
      ) : null}
    </>
  );
}
