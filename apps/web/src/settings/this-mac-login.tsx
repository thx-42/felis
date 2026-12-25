import type { FelisDesktop, ThisMac } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";

/** « Ouvrir felis à l'ouverture de session », for agents that work all day (D-202). */
export function OpenAtLoginRow({
  mac,
  bridge,
  onChanged,
}: {
  mac: ThisMac;
  bridge: FelisDesktop;
  onChanged: (mac: ThisMac) => void;
}) {
  const { t } = useTranslation("settings");
  const [failed, setFailed] = useState(false);
  const change = (on: boolean) => {
    setFailed(false);
    bridge.setOpenAtLogin(on).then(onChanged, () => setFailed(true));
  };
  return (
    <Box>
      <Row
        lead={<IconTile name="bolt" />}
        title={t("mac.login.title")}
        text={t("mac.login.hint")}
        aside={
          <Switch
            label={t("mac.login.title")}
            checked={mac.openAtLogin}
            onChange={change}
          />
        }
      />
      {failed ? (
        <p role="alert" className="m-err">
          {t("mac.login.failed")}
        </p>
      ) : null}
    </Box>
  );
}
