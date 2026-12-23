import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { Box } from "../kit/bits.tsx";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { ToolPins } from "../shell/tool-pins.tsx";
import {
  applyTextSize,
  readTextSize,
  type TextSize,
} from "../theme/text-size.ts";
import {
  applyThemeChoice,
  readThemeChoice,
  type ThemeChoice,
} from "../theme/theme.ts";

const themes: readonly ThemeChoice[] = ["system", "light", "dark"];
const textSizes: readonly TextSize[] = ["normal", "large"];

/** The theme, the language, the text size and the tools, on this device. */
export function AppearanceSection() {
  const { t } = useTranslation("settings");
  const [choice, setChoice] = useState<ThemeChoice>(() =>
    readThemeChoice(localStorage),
  );
  const [textSize, setTextSize] = useState<TextSize>(() =>
    readTextSize(localStorage),
  );
  function choose(next: ThemeChoice) {
    setChoice(next);
    applyThemeChoice(next, document.documentElement, localStorage);
  }
  function chooseTextSize(next: TextSize) {
    setTextSize(next);
    applyTextSize(next, document.documentElement, localStorage);
  }
  return (
    <>
      <Box>
        <Row
          className="m-chr"
          title={t("appearance.themeLabel")}
          aside={
            <Segmented
              label={t("appearance.themeLabel")}
              value={choice}
              options={themes.map((id) => ({
                id,
                label: t(`appearance.theme.${id}`),
              }))}
              onChange={choose}
            />
          }
        />
        <Row
          title={t("appearance.language")}
          aside={<LanguageSwitch className="m-stsel" />}
        />
        <Row
          className="m-chr"
          title={t("appearance.textSizeLabel")}
          aside={
            <Segmented
              label={t("appearance.textSizeLabel")}
              value={textSize}
              options={textSizes.map((id) => ({
                id,
                label: t(`appearance.textSize.${id}`),
              }))}
              onChange={chooseTextSize}
            />
          }
        />
      </Box>
      <ToolPins />
    </>
  );
}
