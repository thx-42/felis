import type { Delivery } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { readDelivery, writeDelivery } from "../chat/send-prefs.ts";
import { Box } from "../kit/bits.tsx";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";

const deliveries: readonly Delivery[] = ["now", "later"];

/** What happens to a message sent while an agent works, on this device. */
export function MessagesSection() {
  const { t } = useTranslation("settings");
  const [delivery, setDelivery] = useState<Delivery>(() => readDelivery());
  return (
    <Box title={t("messages.title")}>
      <Row
        className="m-chr m-wr"
        title={t("messages.deliveryLabel")}
        aside={
          <Segmented
            label={t("messages.deliveryLabel")}
            value={delivery}
            options={deliveries.map((id) => ({
              id,
              label: t(`messages.${id}`),
            }))}
            onChange={(next) => {
              setDelivery(next);
              writeDelivery(next);
            }}
          />
        }
      />
    </Box>
  );
}
