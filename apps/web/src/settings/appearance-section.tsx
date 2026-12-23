import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { Box } from "../kit/bits.tsx";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { ToolPins } from "../shell/tool-pins.tsx";
import {
  applyThemeChoice,
  readThemeChoice,
  type ThemeChoice,
} from "../theme/theme.ts";

const themes: readonly ThemeChoice[] = ["system", "light", "dark"];

/** The theme, the language, and which tools the column shows, on this device. */
export function AppearanceSection() {
  const { t } = useTranslation("settings");
  const [choice, setChoice] = useState<ThemeChoice>(() =>
    readThemeChoice(localStorage),
  );
  function choose(next: ThemeChoice) {
    setChoice(next);
    applyThemeChoice(next, document.documentElement, localStorage);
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
      </Box>
      <ToolPins />
    </>
  );
}
