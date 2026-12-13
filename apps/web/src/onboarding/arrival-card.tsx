import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { arrivalPending, dismissArrival } from "./arrival.ts";

/** Shown in the first conversation, until the user closes it. */
export function ArrivalCard() {
  const { t } = useTranslation("onboarding");
  const [open, setOpen] = useState(() => arrivalPending(localStorage));
  if (!open) return null;
  return (
    <aside
      aria-label={t("arrival.label")}
      className="flex flex-none items-center gap-3 border-b border-line bg-panel px-4 py-2 text-sm"
    >
      <p className="min-w-0 flex-1">
        <Trans
          i18nKey="arrival.text"
          t={t}
          components={{
            strong: <strong />,
            link: (
              <Link
                to="/settings"
                className="font-semibold text-accent underline"
              />
            ),
          }}
        />
      </p>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("arrival.dismiss")}
        onClick={() => {
          dismissArrival(localStorage);
          setOpen(false);
        }}
      >
        <CloseIcon />
      </Button>
    </aside>
  );
}
