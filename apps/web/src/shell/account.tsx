import { type PresenceChoice, presenceChoiceSchema } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { useMyPresence } from "../presence/queries.ts";
import { StatusDot, useStatusLabel } from "../presence/status-dot.tsx";
import { Face } from "./faces.tsx";

/** What others see of each choice. */
const seenAs = {
  online: "online",
  idle: "idle",
  dnd: "dnd",
  invisible: "offline",
} as const satisfies Record<PresenceChoice, string>;

/** One's status, in words under the name or as a dot on a round face. */
function MyStatus({ round }: { round: boolean }) {
  const { t } = useTranslation("shell");
  const label = useStatusLabel();
  const { mine, choose } = useMyPresence();
  const status = mine?.status ?? "offline";
  return (
    <ButtonMenu
      label={t("status.change")}
      className={cn("m-mystatus", round && "m-onface")}
      entries={presenceChoiceSchema.options.map((choice) => ({
        label: t(`status.choice.${choice}`),
        mark: (
          <StatusDot status={seenAs[choice]} className="flex-none ring-0" />
        ),
        ...(choice === "dnd" ? { hint: t("status.dndHint") } : {}),
        current: choice === mine?.choice,
        onSelect: () => choose.mutate(choice),
      }))}
    >
      <StatusDot status={status} className={round ? "" : "ring-0"} />
      {round ? null : <span className="truncate">{label(status)}</span>}
    </ButtonMenu>
  );
}

/** Oneself: a line under the column, or a round face at the top of a phone. */
export function Account({ round = false }: { round?: boolean }) {
  const { t } = useTranslation("shell");
  const user = useMe().data?.user;
  if (user === undefined) return null;
  return (
    <div className={cn("m-account", round || "m-inline")} data-tour="account">
      <Link
        to="/settings"
        title={t("user.settings")}
        className={round ? "m-round" : "m-acc"}
      >
        <Face human size={32} who={{ ...user, name: user.displayName }} />
        {round ? (
          <span className="sr-only">{t("user.settings")}</span>
        ) : (
          <span className="min-w-0 truncate">{user.displayName}</span>
        )}
      </Link>
      <MyStatus round={round} />
    </div>
  );
}
