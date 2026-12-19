import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { plainText } from "./read-aloud.ts";
import { canReadAloud, speak } from "./speaker.ts";
import { loadVoiceSettings } from "./voice-settings.ts";

/** Reading one reply aloud: its button and its menu entry share it. */
export function useReadAloud(markdown: string) {
  const { t } = useTranslation("chat");
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  if (!canReadAloud(loadVoiceSettings()) || markdown.trim() === "") {
    return undefined;
  }
  const label = reading
    ? t("readAloud.stop")
    : failed
      ? t("readAloud.failed")
      : t("readAloud.read");
  const toggle = () => {
    if (reading) {
      stop.current?.();
      setReading(false);
      return;
    }
    setReading(true);
    setFailed(false);
    stop.current = speak(
      plainText(markdown),
      loadVoiceSettings(),
      (failure) => {
        setReading(false);
        setFailed(failure);
      },
    );
  };
  return { label, reading, toggle };
}
