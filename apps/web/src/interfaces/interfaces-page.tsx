import {
  type UiCard,
  type UiRuleId,
  uiProblems,
  uiRuleIds,
} from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { UiCardView } from "../chat/ui-card.tsx";
import { Segmented } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { Studio } from "../kit/studio.tsx";
import { cn } from "../lib/cn.ts";
import { useAiSettings } from "../settings/ai-queries.ts";
import { useSpace } from "../space/queries.ts";
import { carelessCard } from "./careless.ts";
import { type ExampleId, exampleCard, exampleIds } from "./examples.ts";
import { Resizable } from "./resizable.tsx";

function Back({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("interfaces");
  const own = useSpace()?.id === workspaceId;
  const search = { section: "providers", tab: "interfaces" } as const;
  const shared = {
    className: "m-round",
    "aria-label": t("back"),
    children: <Icon name="back" />,
  };
  return own ? (
    <Link to="/settings" search={search} {...shared} />
  ) : (
    <Link
      to="/w/$workspaceId/settings"
      params={{ workspaceId }}
      search={search}
      {...shared}
    />
  );
}

function Rules({ broken }: { broken: ReadonlySet<UiRuleId> }) {
  const { t } = useTranslation("interfaces");
  return (
    <ol className="m-grl">
      {uiRuleIds.map((id) => (
        <li key={id} className={broken.has(id) ? "m-ko" : undefined}>
          <i>
            <Icon name={broken.has(id) ? "x" : "ok"} />
          </i>
          <span>
            <b>{t(`rules.${id}.name`)}</b>
            <small>{t(`rules.${id}.text`)}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The rules at the side; on the comparison, what they spare. */
function Side({
  broken,
  careless,
  onCareless,
}: {
  broken: ReadonlySet<UiRuleId>;
  /** Undefined where there is no careless version to compare with. */
  careless: boolean | undefined;
  onCareless: (careless: boolean) => void;
}) {
  const { t } = useTranslation("interfaces");
  return (
    <aside>
      <div className="m-flx m-gsd">
        <b className="m-gr">
          {broken.size > 0
            ? t("broken", { count: broken.size })
            : t("tenRules")}
        </b>
        {careless === undefined ? null : (
          <Segmented
            label={t("compareRules")}
            value={careless ? "without" : "with"}
            options={(["with", "without"] as const).map((id) => ({
              id,
              label: t(id),
            }))}
            onChange={(next) => onCareless(next === "without")}
          />
        )}
      </div>
      {broken.size > 0 ? (
        <div className="m-pan m-rfs">
          <b>{t("refused")}</b>
          <p>{t("refusedText")}</p>
        </div>
      ) : null}
      <Rules broken={broken} />
    </aside>
  );
}

function Drawn({
  card,
  id,
  workspaceId,
}: {
  card: UiCard;
  id: string;
  workspaceId: string;
}) {
  const { t } = useTranslation("interfaces");
  const [sent, setSent] = useState(false);
  const look = useAiSettings(workspaceId).data?.settings.uiStyle;
  return (
    <>
      <UiCardView
        card={card}
        messageId={`example-${id}`}
        look={look}
        onSend={() => setSent(true)}
      />
      {sent ? (
        <p role="status" className="m-hint2">
          {t("wouldSend")}
        </p>
      ) : null}
    </>
  );
}

type View = "drawn" | "sent";

/** « Interfaces des agents »: eight examples to try at any width, and the rules they follow. */
export function InterfacesPage({ workspaceId }: { workspaceId: string }) {
  const { t, i18n } = useTranslation("interfaces");
  const desktop = useDesktop();
  const [open, setOpen] = useState<ExampleId>("compare");
  const [careless, setCareless] = useState(false);
  const [view, setView] = useState<View>("drawn");
  const without = careless && open === "compare";
  const locale = i18n.resolvedLanguage ?? "fr";
  // Kept while nothing changes: a new card starts the surface over.
  const [cards] = useState(() => new Map<string, UiCard>());
  const key = `${locale}-${without ? "careless" : open}`;
  const card =
    cards.get(key) ??
    (without ? carelessCard(t) : exampleCard(open, t, locale));
  cards.set(key, card);
  const broken = new Set(uiProblems(card).map(({ rule }) => rule));
  const drawn = (
    <Drawn key={key} id={key} card={card} workspaceId={workspaceId} />
  );
  return (
    <Studio
      hue={305}
      back={<Back workspaceId={workspaceId} />}
      title={t("title")}
      actions={
        !desktop ? null : (
          <Segmented
            label={t("view")}
            value={view}
            options={(["drawn", "sent"] as const).map((id) => ({
              id,
              label: t(`views.${id}`),
            }))}
            onChange={setView}
          />
        )
      }
    >
      <div className={cn("m-gui", !desktop && "m-one")}>
        <nav className="m-gnv" aria-label={t("examples")}>
          {exampleIds.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === open}
              className={id === open ? "m-on" : undefined}
              onClick={() => {
                setOpen(id);
                setCareless(false);
              }}
            >
              {t(`${id}.name`)}
            </button>
          ))}
        </nav>
        <main>
          {desktop && view === "sent" ? (
            <>
              <pre className="m-cdx">{JSON.stringify(card, null, 2)}</pre>
              <p className="m-hint2">{t("sentHint")}</p>
            </>
          ) : desktop ? (
            <Resizable>{drawn}</Resizable>
          ) : (
            drawn
          )}
        </main>
        <Side
          broken={broken}
          careless={open === "compare" ? careless : undefined}
          onCareless={setCareless}
        />
      </div>
    </Studio>
  );
}
