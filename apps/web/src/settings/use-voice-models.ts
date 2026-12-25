import type { LocalVoiceModel, VoiceModels } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { VoiceBridge } from "../voice/voice-bridge.ts";

/** The models of this device and what they are doing; nothing in a browser. */
export function useVoiceModels(bridge: VoiceBridge | undefined) {
  const { t } = useTranslation("settings");
  const [models, setModels] = useState<Partial<VoiceModels> | undefined>(
    undefined,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (bridge === undefined) return;
    let live = true;
    const off = bridge.onVoice(setModels);
    bridge.voice().then(
      (next) => {
        if (live) setModels(next);
      },
      () => {
        if (live) setError(t("voice.model.actionFailed"));
      },
    );
    return () => {
      live = false;
      off();
    };
  }, [bridge, t]);
  const run = async (action: () => Promise<Partial<VoiceModels>>) => {
    setBusy(true);
    setError(null);
    try {
      setModels(await action());
    } catch {
      setError(t("voice.model.actionFailed"));
    } finally {
      setBusy(false);
    }
  };
  return {
    models,
    busy,
    error,
    install: (model: LocalVoiceModel) =>
      void (bridge && run(() => bridge.installVoice(model))),
    remove: (model: LocalVoiceModel) =>
      void (bridge && run(() => bridge.removeVoice(model))),
  };
}

export type VoiceModelsControl = ReturnType<typeof useVoiceModels>;
