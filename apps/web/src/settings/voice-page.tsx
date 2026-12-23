import type { DictationEngine, ReadingEngine } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { columnsClass } from "../manage/frame.tsx";
import { useMe } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { speak } from "../voice/speaker.ts";
import { useVoiceSources, type VoiceSource } from "../voice/voice-api.ts";
import { phoneVoice, voiceBridge } from "../voice/voice-bridge.ts";
import {
  readAloudRates,
  useVoiceSettings,
  type VoiceSettings,
} from "../voice/voice-settings.ts";
import { GroupHead } from "./kit.tsx";
import { SwitchLine } from "./switch-line.tsx";
import { useVoiceModels, type VoiceModelsControl } from "./use-voice-models.ts";
import { DictationCard } from "./voice-dictation.tsx";
import { ReadingEngines } from "./voice-reading.tsx";

type Update = (patch: Partial<VoiceSettings>) => void;

function rateLabel(rate: number): string {
  return new Intl.NumberFormat(currentLocale(), {
    maximumFractionDigits: 2,
  }).format(rate);
}

function ReadingOptions({
  settings,
  update,
}: {
  settings: VoiceSettings;
  update: Update;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-3 text-sm">
      <SwitchLine
        label={t("voice.listen.auto")}
        on={settings.auto}
        onChange={(auto) => update({ auto })}
      />
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1">{t("voice.listen.speed")}</span>
        <fieldset className="seg" aria-label={t("voice.listen.speed")}>
          {readAloudRates.map((rate) => (
            <button
              key={rate}
              type="button"
              aria-pressed={settings.rate === rate}
              className={cn(settings.rate === rate && "on")}
              onClick={() => update({ rate })}
            >
              {rateLabel(rate)}×
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

function ListenCard({
  control,
  sources,
  settings,
  update,
}: {
  control: VoiceModelsControl | undefined;
  sources: VoiceSource[];
  settings: VoiceSettings;
  update: Update;
}) {
  const { t } = useTranslation("settings");
  // In a browser without a provider, nothing can read aloud yet.
  const usable = control !== undefined || sources.length > 0;
  return (
    <section className="flex flex-col">
      <GroupHead title={t("voice.listen.title")} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
          <ReadingEngines
            control={control}
            sources={sources}
            engine={settings.reading}
            choose={(reading: ReadingEngine) => update({ reading })}
          />
        </div>
        {usable ? (
          <div className="card flex flex-col gap-4 p-4">
            <div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => speak(t("voice.listen.sampleText"), settings)}
              >
                {t("voice.listen.sample")}
              </Button>
            </div>
            <ReadingOptions settings={settings} update={update} />
          </div>
        ) : null}
        {control !== undefined &&
        phoneVoice() === undefined &&
        settings.reading.kind === "mac" ? (
          <p className="t3 text-sm">{t("voice.listen.voicesHelp")}</p>
        ) : null}
      </div>
    </section>
  );
}

/** Where what is said goes: this device, or the providers chosen. */
function Privacy({
  settings,
  sources,
  onDevice,
}: {
  settings: VoiceSettings;
  sources: VoiceSource[];
  onDevice: boolean;
}) {
  const { t } = useTranslation("settings");
  const used = [settings.dictation, settings.reading].flatMap((engine) =>
    engine.kind === "api"
      ? (sources.find((source) => source.providerId === engine.providerId)
          ?.name ?? [])
      : [],
  );
  const names = [...new Set(used)].join(", ");
  const stays =
    phoneVoice() === undefined ? t("voice.privacy") : t("voice.privacyPhone");
  if (names === "" && !onDevice) return null;
  return (
    <p className="t3 flex items-center gap-2 text-xs">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-3.5 flex-none"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      {names === "" ? stays : t("voice.privacySent", { names })}
    </p>
  );
}

/** Settings › Voice: who listens and who reads aloud (D-197, D-200). */
export function VoicePage() {
  const bridge = voiceBridge();
  const models = useVoiceModels(bridge);
  const control = bridge === undefined ? undefined : models;
  const me = useMe();
  const workspaceIds = (me.data?.workspaces ?? []).map((item) => item.id);
  const { sources } = useVoiceSources(workspaceIds);
  const [settings, update] = useVoiceSettings();
  return (
    <div className="flex flex-col gap-7">
      <div className={columnsClass}>
        <DictationCard
          control={control}
          sources={sources}
          engine={settings.dictation}
          choose={(dictation: DictationEngine) => update({ dictation })}
        />
        <ListenCard
          control={control}
          sources={sources}
          settings={settings}
          update={update}
        />
      </div>
      <Privacy
        settings={settings}
        sources={sources}
        onDevice={control !== undefined}
      />
    </div>
  );
}
