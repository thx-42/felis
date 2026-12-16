import { type AgentAppearance, randomAppearance } from "@felis/shared";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Collection } from "./cat-studio-sections.tsx";
import type { StudioProps, Tab } from "./cat-studio-types.ts";
import { EditorLayout, ModeSwitch, StudioHeader } from "./cat-studio-views.tsx";
import "./cat-studio.css";

type Style = AgentAppearance["style"];
function useDraft({ appearance, onChange }: StudioProps) {
  const history = useRef<AgentAppearance[]>([]);
  const drafts = useRef<Partial<Record<Style, AgentAppearance>>>({});
  function change(next: AgentAppearance) {
    if (JSON.stringify(next) === JSON.stringify(appearance)) return;
    drafts.current[appearance.style] = appearance;
    history.current = [...history.current.slice(-29), appearance];
    onChange(next);
  }
  function switchStyle(style: Style) {
    if (style === appearance.style) return;
    const next = drafts.current[style] ?? { ...appearance, style };
    change(style === "minimal" ? { ...next, mood: "neutral" } : next);
  }
  function undo() {
    const previous = history.current.pop();
    if (previous) {
      drafts.current[appearance.style] = appearance;
      onChange(previous);
    }
  }
  return { change, switchStyle, undo, canUndo: history.current.length > 0 };
}

export function CatStudio(input: StudioProps) {
  const { t } = useTranslation("avatar");
  const [tab, setTab] = useState<Tab>("presets");
  const [collection, setCollection] = useState(false);
  const draft = useDraft(input);
  const { appearance } = input;
  const minimal = appearance.style === "minimal";
  const props = { ...input, onChange: draft.change };
  function randomize() {
    const random = randomAppearance();
    draft.change(
      minimal ? { ...appearance, hue: random.hue, tone: "bright" } : random,
    );
  }
  return (
    <section className="cat-studio" aria-label={t("studio.title")}>
      <div className="cat-studio-top">
        {(!collection || minimal) && (
          <ModeSwitch style={appearance.style} onStyle={draft.switchStyle} />
        )}
        <StudioHeader
          minimal={minimal}
          collection={collection && !minimal}
          canUndo={draft.canUndo}
          onCollection={() => setCollection(!collection)}
          onUndo={() => {
            setCollection(false);
            draft.undo();
          }}
        />
      </div>
      {collection && !minimal ? (
        <Collection
          props={{
            ...props,
            onChange: (next) => {
              draft.change(next);
              setCollection(false);
              setTab("accessories");
            },
          }}
        />
      ) : (
        <EditorLayout
          props={props}
          tab={tab}
          onTab={setTab}
          onRandom={randomize}
        />
      )}
    </section>
  );
}
