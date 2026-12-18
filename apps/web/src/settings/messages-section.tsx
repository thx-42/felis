import type { Delivery } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { readDelivery, writeDelivery } from "../chat/send-prefs.ts";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { GroupHead } from "./kit.tsx";

const deliveries: readonly Delivery[] = ["now", "later"];
const chatIcon = "M4 5h16v11H9l-5 4z";

/** What happens to a message sent while an agent works, on this device. */
export function MessagesSection() {
  const { t } = useTranslation("settings");
  const [delivery, setDelivery] = useState<Delivery>(() => readDelivery());
  return (
    <section className="flex flex-col">
      <GroupHead title={t("messages.title")} />
      <div className="card card-pad flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <LineIcon
            d={chatIcon}
            className="mt-0.5 size-5 flex-none text-ink-2"
          />
          <b className="leading-snug font-semibold">
            {t("messages.deliveryLabel")}
          </b>
        </div>
        <div className="seg self-start">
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
    </section>
  );
}
