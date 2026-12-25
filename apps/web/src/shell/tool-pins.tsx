import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { togglePin, usePinnedTools } from "./pinned-tools.ts";
import { tools } from "./tools.ts";

/** Which tools are pinned to the column, on this device. */
export function ToolPins() {
  const { t } = useTranslation("shell");
  const pinned = usePinnedTools();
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
              checked={pinned.includes(key)}
              onChange={() => togglePin(key)}
            />
          }
        />
      ))}
    </Box>
  );
}
