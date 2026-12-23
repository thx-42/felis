import type { WorkflowNodeType } from "@felis/shared";
import {
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { isComposing } from "../lib/composing.ts";
import type { NodeFamily } from "./flow-model.ts";
import { familyGlyph, Glyph, NodeIcon } from "./node-icon.tsx";

export const NODE_LIBRARY_ID = "workflow-node-library";
/** The drag payload a library entry carries onto the canvas. */
export const NODE_DRAG_TYPE = "application/x-felis-node";

/** In the order a workflow reads: what starts it, what it does, what it tells. */
const FAMILIES: readonly {
  family: NodeFamily;
  types: readonly WorkflowNodeType[];
}[] = [
  {
    family: "trigger",
    types: ["manual", "schedule", "mail", "webhook", "calendar"],
  },
  { family: "ai", types: ["agent", "quarantine"] },
  { family: "action", types: ["http", "bash", "read_file", "mcp"] },
  { family: "logic", types: ["if", "wait"] },
  { family: "output", types: ["message", "notify", "calendar_event"] },
];

/** The node type a drag payload names, if it is one. */
export function libraryType(value: string): WorkflowNodeType | undefined {
  return FAMILIES.flatMap(({ types }) => types).find((type) => type === value);
}

const fold = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function matches(text: string, query: string): boolean {
  return fold(text).includes(fold(query.trim()));
}

function startDrag(event: DragEvent<HTMLButtonElement>, type: string): void {
  event.dataTransfer.setData(NODE_DRAG_TYPE, type);
  event.dataTransfer.effectAllowed = "copy";
}

/**
 * Every node type, grouped by family and searchable; a click (or Enter on the
 * search) hands the type back, a drag drops it where it lands.
 */
export function NodeLibrary({
  onPick,
  onClose,
  style,
  floating = false,
}: {
  onPick: (type: WorkflowNodeType) => void;
  onClose?: () => void;
  style?: CSSProperties;
  floating?: boolean;
}) {
  const { t } = useTranslation("workflows");
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    search.current?.focus();
  }, []);

  const text = (type: WorkflowNodeType) =>
    `${t(`titles.${type}`)} ${t(`library.hints.${type}`)}`;
  const shown = FAMILIES.map(({ family, types }) => ({
    family,
    types: types.filter((type) => matches(text(type), query)),
  })).filter(({ types }) => types.length > 0);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    // A block whose name starts with the search comes before a mere mention.
    const all = shown.flatMap(({ types }) => types);
    const named = all.find((type) =>
      fold(t(`titles.${type}`)).startsWith(fold(query.trim())),
    );
    const first = named ?? all[0];
    if (first !== undefined) onPick(first);
  }

  return (
    <section
      id={floating ? undefined : NODE_LIBRARY_ID}
      aria-label={t("library.title")}
      className={cn("flow-library", floating && "flow-library-floating")}
      style={style}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isComposing(event) && onClose) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <form className="flow-library-search" onSubmit={submit}>
        <Glyph name="search" />
        <input
          ref={search}
          type="search"
          aria-label={t("library.search")}
          placeholder={t("library.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && isComposing(event)) {
              event.preventDefault();
            }
          }}
        />
      </form>
      {shown.length === 0 ? (
        <p className="flow-library-empty">{t("library.none")}</p>
      ) : null}
      {shown.map(({ family, types }) => (
        <div key={family} className="flow-library-family-block">
          <h3 className={cn("flow-library-family", `flow-family-${family}`)}>
            <Glyph name={familyGlyph(family)} />
            {t(`library.families.${family}`)}
          </h3>
          <ul>
            {types.map((type) => (
              <li key={type}>
                <button
                  type="button"
                  draggable
                  onDragStart={(event) => startDrag(event, type)}
                  onClick={() => onPick(type)}
                >
                  <NodeIcon type={type} family={family} />
                  <span className="flow-library-text">
                    <strong>{t(`titles.${type}`)}</strong>
                    <small>{t(`library.hints.${type}`)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
