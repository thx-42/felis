import type { FelisDesktop, ThisMac } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { SetCard } from "./kit.tsx";

const boltIcon = "M13 2 4 14h6l-1 8 9-12h-6z";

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
    <SetCard tint="var(--accent)" className="min-h-0">
      <label className="relative flex items-center gap-3.5 text-sm">
        <span
          aria-hidden="true"
          className="grid size-9 flex-none place-items-center rounded-sm bg-raised text-accent"
        >
          <LineIcon d={boltIcon} className="size-[18px]" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold">{t("mac.login.title")}</span>
          <span className="t3 text-[13px]">{t("mac.login.hint")}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={t("mac.login.title")}
          aria-checked={mac.openAtLogin}
          className="peer sr-only"
          checked={mac.openAtLogin}
          onChange={(event) => change(event.target.checked)}
        />
        <span
          aria-hidden="true"
          className={cn(
            "switch peer-focus-visible:ring-2 peer-focus-visible:ring-accent",
            mac.openAtLogin && "on",
          )}
        />
      </label>
      {failed ? (
        <p role="alert" className="relative text-danger text-sm">
          {t("mac.login.failed")}
        </p>
      ) : null}
    </SetCard>
  );
}
