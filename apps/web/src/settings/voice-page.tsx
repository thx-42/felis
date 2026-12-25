import type { DictationEngine, ReadingEngine } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Box } from "../kit/bits.tsx";
import { Segmented, Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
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
    <>
      <Row
        title={t("voice.listen.auto")}
        aside={
          <Switch
            label={t("voice.listen.auto")}
            checked={settings.auto}
            onChange={(auto) => update({ auto })}
          />
        }
      />
      <Row
        className="m-chr m-wr"
        title={t("voice.listen.speed")}
        aside={
          <Segmented
            label={t("voice.listen.speed")}
            value={String(settings.rate)}
            options={readAloudRates.map((rate) => ({
              id: String(rate),
              label: `${rateLabel(rate)}×`,
            }))}
            onChange={(id) => {
              const rate = readAloudRates.find((one) => String(one) === id);
              if (rate !== undefined) update({ rate });
            }}
          />
        }
      />
      <Row
        title={t("voice.listen.sample")}
        aside={
          <Button
            size="sm"
            onClick={() => speak(t("voice.listen.sampleText"), settings)}
          >
            {t("voice.listen.play")}
          </Button>
        }
      />
    </>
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
    <section>
      <GroupHead title={t("voice.listen.title")} />
      <div className="m-box">
        <ReadingEngines
          control={control}
          sources={sources}
          engine={settings.reading}
          choose={(reading: ReadingEngine) => update({ reading })}
        />
      </div>
      {usable ? (
        <Box>
          <ReadingOptions settings={settings} update={update} />
        </Box>
      ) : null}
      {control !== undefined &&
      phoneVoice() === undefined &&
      settings.reading.kind === "mac" ? (
        <p className="m-hint2">{t("voice.listen.voicesHelp")}</p>
      ) : null}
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
    <p className="m-hint2">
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
    <>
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
      <Privacy
        settings={settings}
        sources={sources}
        onDevice={control !== undefined}
      />
    </>
  );
}
