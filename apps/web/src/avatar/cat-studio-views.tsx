import type { AgentAppearance } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CatAvatar } from "./cat-avatar.tsx";
import { MinimalPalette, TabPanel } from "./cat-studio-sections.tsx";
import type { StudioProps, Tab } from "./cat-studio-types.ts";

function EditorTabs({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const { t } = useTranslation("avatar");
  const tabs: Tab[] = ["presets", "coat", "face", "accessories"];
  return (
    <fieldset className="cat-studio-tabs">
      <legend className="sr-only">{t("studio.title")}</legend>
      {tabs.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={tab === name}
          className={cn(tab === name && "is-active")}
          onClick={() => onTab(name)}
        >
          {name === "presets" ? t("studio.presets") : t(`groups.${name}`)}
        </button>
      ))}
    </fieldset>
  );
}

function Preview({
  seed,
  kind,
  appearance,
  onRandom,
}: Pick<StudioProps, "seed" | "kind" | "appearance"> & {
  onRandom: () => void;
}) {
  const { t } = useTranslation("avatar");
  return (
    <aside className="cat-studio-preview">
      <div className="cat-studio-hero banner">
        <div className="fade fade-up" />
        <CatAvatar seed={seed} kind={kind} appearance={appearance} size={184} />
      </div>
      <div className="cat-studio-size-previews">
        {[48, 32, 20].map((size) => (
          <figure key={size}>
            <CatAvatar
              seed={seed}
              kind={kind}
              appearance={appearance}
              size={size}
              still
            />
            <figcaption>{t("studio.size", { size })}</figcaption>
          </figure>
        ))}
      </div>
      <Button type="button" variant="secondary" onClick={onRandom}>
        {t("random")}
      </Button>
    </aside>
  );
}

export function StudioHeader({
  collection,
  canUndo,
  onCollection,
  onUndo,
  minimal,
}: {
  collection: boolean;
  canUndo: boolean;
  onCollection: () => void;
  onUndo: () => void;
  minimal: boolean;
}) {
  const { t } = useTranslation("avatar");
  return (
    <header className="cat-studio-header">
      <h2 className="sr-only">{t("studio.title")}</h2>
      <div className="cat-studio-header-actions">
        {!minimal && (
          <button
            type="button"
            className="cat-studio-link"
            onClick={onCollection}
          >
            {collection ? t("studio.back") : t("studio.collection")}
          </button>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={onUndo}
          disabled={!canUndo}
        >
          {t("studio.undo")}
        </Button>
      </div>
    </header>
  );
}

export function ModeSwitch({
  style,
  onStyle,
}: {
  style: AgentAppearance["style"];
  onStyle: (style: AgentAppearance["style"]) => void;
}) {
  const { t } = useTranslation("avatar");
  return (
    <fieldset className="cat-studio-mode">
      <legend className="sr-only">{t("studio.title")}</legend>
      {(["classic", "minimal"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={style === mode}
          className={style === mode ? "is-active" : ""}
          onClick={() => onStyle(mode)}
        >
          {t(`style.${mode}`)}
        </button>
      ))}
    </fieldset>
  );
}

export function EditorLayout({
  props,
  tab,
  onTab,
  onRandom,
}: {
  props: StudioProps;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onRandom: () => void;
}) {
  return (
    <div className="cat-studio-layout">
      <Preview
        seed={props.seed}
        kind={props.kind}
        appearance={props.appearance}
        onRandom={onRandom}
      />
      <div className="cat-studio-editor">
        {props.appearance.style === "minimal" ? (
          <MinimalPalette props={props} />
        ) : (
          <>
            <EditorTabs tab={tab} onTab={onTab} />
            <div className="cat-studio-panel">
              <TabPanel tab={tab} props={props} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
