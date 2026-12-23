import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { toggleSpace, useHiddenSpaces } from "../workflows/hidden-spaces.ts";
import { tools } from "./tools.ts";

/** Which tools the column shows, on this device; the search still finds the others. */
export function ToolPins() {
  const { t } = useTranslation("shell");
  const hidden = useHiddenSpaces();
  return (
    <Box title={t("tools.shown")}>
      {tools.map(({ key, icon }) => (
        <Row
          key={key}
          lead={<IconTile name={icon} />}
          title={t(`tools.${key}.name`)}
          text={t(`tools.${key}.text`)}
          aside={
            <Switch
              label={t(`tools.${key}.name`)}
              checked={!hidden.includes(key)}
              onChange={() => toggleSpace(key)}
            />
          }
        />
      ))}
    </Box>
  );
}
