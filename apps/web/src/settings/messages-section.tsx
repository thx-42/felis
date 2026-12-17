import type { Delivery } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { readDelivery, writeDelivery } from "../chat/send-prefs.ts";
import { cn } from "../lib/cn.ts";
import { Section } from "./section.tsx";

const deliveries: readonly Delivery[] = ["now", "later"];

/** What happens to a message sent while an agent works, on this device. */
export function MessagesSection() {
  const { t } = useTranslation("settings");
  const [delivery, setDelivery] = useState<Delivery>(() => readDelivery());
  return (
    <Section title={t("messages.title")}>
      <div className="card flex min-h-14 flex-wrap items-center gap-3 p-1.5 pl-4">
        <h3 className="min-w-0 flex-1 basis-60 font-medium">
          {t("messages.deliveryLabel")}
        </h3>
        <div className="seg">
          {deliveries.map((option) => (
            <button
              key={option}
              type="button"
              className={cn(delivery === option && "on")}
              aria-pressed={delivery === option}
              onClick={() => {
                setDelivery(option);
                writeDelivery(option);
              }}
            >
              {t(`messages.${option}`)}
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}
