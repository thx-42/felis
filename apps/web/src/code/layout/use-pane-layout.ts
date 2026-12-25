import { useCallback, useState } from "react";
import { v4 as uuid } from "uuid";
import { z } from "zod";
import {
  canCut,
  chatTree,
  closePane,
  leaves,
  type PaneKind,
  type PaneNode,
  paneNodeSchema,
  roomFor,
  setKind,
  splitPane,
  toggleTool,
} from "./pane-tree.ts";

const savedSchema = z.object({ tree: paneNodeSchema, focus: z.string() });

type State = { tree: PaneNode; focus: string };

/** What the layout tells the human when it does not do what was asked. */
export type Notice =
  | { type: "tooSmall" }
  | { type: "replaced"; from: PaneKind; to: PaneKind };

const storageKey = (projectId: string) => `felis-panes-${projectId}`;
const newId = () => uuid().slice(0, 8);

function fresh(): State {
  return { tree: chatTree("chat"), focus: "chat" };
}

/** A saved layout that no longer reads (older version, edited by hand) gives way to the default. */
function load(projectId: string | undefined): State {
  if (projectId === undefined) return fresh();
  const raw = localStorage.getItem(storageKey(projectId));
  if (raw === null) return fresh();
  try {
    const saved = savedSchema.safeParse(JSON.parse(raw));
    return saved.success ? saved.data : fresh();
  } catch {
    return fresh();
  }
}

function sizeOf(paneId: string): { width: number; height: number } {
  const element = document.querySelector<HTMLElement>(
    `[data-pane="${CSS.escape(paneId)}"]`,
  );
  // A pane not drawn yet is assumed roomy: the page is about to make it.
  return element === null
    ? { width: 9999, height: 9999 }
    : { width: element.offsetWidth, height: element.offsetHeight };
}

/** The tree of panes of one project, its focus, and what the buttons do to it. */
export function usePaneLayout(projectId: string | undefined) {
  const [state, setState] = useState(() => load(projectId));
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const commit = useCallback(
    (next: State) => {
      setState(next);
      if (projectId !== undefined) {
        localStorage.setItem(storageKey(projectId), JSON.stringify(next));
      }
    },
    [projectId],
  );
  const split = (paneId: string, direction: "row" | "col", kind: PaneKind) => {
    if (!canCut(sizeOf(paneId), direction)) {
      setNotice({ type: "tooSmall" });
      return;
    }
    const cut = splitPane(state.tree, paneId, direction, kind, newId);
    commit({ tree: cut.tree, focus: cut.added });
  };
  const close = (paneId: string) => {
    const tree = closePane(state.tree, paneId);
    const focus = leaves(tree).some((leaf) => leaf.id === state.focus)
      ? state.focus
      : (leaves(tree)[0]?.id ?? state.focus);
    commit({ tree, focus });
  };
  const retype = (paneId: string, kind: PaneKind) =>
    commit({ tree: setKind(state.tree, paneId, kind), focus: paneId });
  const tool = (kind: PaneKind) => {
    const next = toggleTool(
      state.tree,
      kind,
      state.focus,
      (id) => roomFor(sizeOf(id)),
      (id) => sizeOf(id).width * sizeOf(id).height,
      newId,
    );
    commit({ tree: next.tree, focus: next.focus });
    if (next.replaced !== undefined) {
      setNotice({ type: "replaced", from: next.replaced, to: kind });
    }
  };
  return {
    tree: state.tree,
    focus: state.focus,
    notice,
    dismiss: () => setNotice(undefined),
    focusOn: (paneId: string) => setState({ ...state, focus: paneId }),
    split,
    close,
    retype,
    tool,
  };
}

export type PaneLayout = ReturnType<typeof usePaneLayout>;
