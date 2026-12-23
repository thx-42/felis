import { presenceChoiceSchema } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useMyPresence } from "../presence/queries.ts";
import { StatusDot } from "../presence/status-dot.tsx";
import { useTour } from "../tour/tour-context.tsx";
import { Face } from "./faces.tsx";

/** The dot on one's own face: the choice of statuses, and the tour again. */
function MyStatus() {
  const { t } = useTranslation(["shell", "onboarding"]);
  const { start } = useTour();
  const { mine, choose } = useMyPresence();
  return (
    <ButtonMenu
      label={t("shell:status.change")}
      className="m-mystatus"
      entries={[
        ...presenceChoiceSchema.options.map((choice) => ({
          label: `${choice === mine?.choice ? "✓ " : ""}${t(`shell:status.choice.${choice}`)}`,
          onSelect: () => choose.mutate(choice),
        })),
        { label: t("onboarding:tour.replay"), onSelect: start },
      ]}
    >
      <StatusDot status={mine?.status ?? "offline"} />
    </ButtonMenu>
  );
}

/** Oneself: a line under the column, or a round face at the top of a phone. */
export function Account({ round = false }: { round?: boolean }) {
  const { t } = useTranslation("shell");
  const user = useMe().data?.user;
  if (user === undefined) return null;
  return (
    <div className="m-account" data-tour="account">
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
      <MyStatus />
    </div>
  );
}
