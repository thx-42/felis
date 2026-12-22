import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Link } from "@tanstack/react-router";
import {
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { cn } from "../lib/cn.ts";
import { NeedsBadge } from "../panel/needs-badge.tsx";
import { WorkspaceFace } from "../ui/workspace-face.tsx";
import type { RailWorkspace, WorkspaceOpener } from "./rail.tsx";
import { moveId, orderByIds, useWorkspaceOrder } from "./workspace-order.ts";

export const tileClass =
  "relative grid size-10 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** The ring of the current place, as in the shell mockup. */
export const tileActiveClass =
  "shadow-[0_0_0_2px_var(--bg),0_0_0_4px_var(--ink-2)]";

/** A plain click, not one that asks for another tab or window. */
const plain = (event: MouseEvent) =>
  event.button === 0 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** The click that ends a drag would follow the dropped tile's link: it is dropped. */
function swallowNextClick(): void {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(
    () => window.removeEventListener("click", swallow, { capture: true }),
    100,
  );
}

type TileProps = {
  workspace: RailWorkspace;
  active: boolean;
  unread: number;
  needs: number;
  opener: WorkspaceOpener | undefined;
  tourAnchor: boolean;
};

type TileTip = { left: number; top: number };

/** The tile's name, followed at the level of the tile, outside the scrolling rail. */
function useTileTip() {
  const [tip, setTip] = useState<TileTip>();
  const show = (tile: Element) => {
    const box = tile.getBoundingClientRect();
    setTip({ left: box.right + 12, top: box.top + box.height / 2 });
  };
  const hide = () => setTip(undefined);
  useEffect(() => {
    if (tip === undefined) return;
    const clear = () => setTip(undefined);
    window.addEventListener("scroll", clear, true);
    return () => window.removeEventListener("scroll", clear, true);
  }, [tip]);
  return { tip, show, hide };
}

function WorkspaceTip({ name, tip }: { name: string; tip: TileTip }) {
  return createPortal(
    <span
      aria-hidden="true"
      style={{ left: tip.left, top: tip.top }}
      className="pop pointer-events-none fixed z-30 -translate-y-1/2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-semibold text-ink"
    >
      {name}
    </span>,
    document.body,
  );
}

/** A workspace's tile: its colour dissolving from the top, ringed when one is there. */
function WorkspaceTile({
  workspace,
  active,
  unread,
  needs,
  opener,
  tourAnchor,
}: TileProps) {
  const color = workspace.color ?? "var(--accent)";
  const sortable = useSortable({ id: workspace.id });
  const { tip, show, hide } = useTileTip();
  const onFocus = (event: FocusEvent<HTMLAnchorElement>) => {
    if (event.currentTarget.matches(":focus-visible"))
      show(event.currentTarget);
  };
  return (
    <span
      ref={sortable.setNodeRef}
      {...sortable.attributes}
      {...sortable.listeners}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn(
        "group relative flex touch-none",
        sortable.isDragging && "z-20 cursor-grabbing",
      )}
    >
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId: workspace.id }}
        draggable={false}
        onPointerEnter={(event) => {
          show(event.currentTarget);
          void opener?.prepare(workspace.id);
        }}
        onPointerLeave={hide}
        onFocus={onFocus}
        onBlur={hide}
        onClick={(event) => {
          if (event.defaultPrevented || opener === undefined || !plain(event)) {
            return;
          }
          event.preventDefault();
          void opener.open(workspace.id);
        }}
        aria-label={workspace.name}
        data-tour={tourAnchor ? "workspace" : undefined}
        aria-current={active ? "page" : undefined}
        style={{ "--ws": color } as CSSProperties}
        className={cn(
          tileClass,
          "overflow-hidden bg-raised hover:bg-hover",
          active && tileActiveClass,
        )}
      >
        <span
          aria-hidden="true"
          className="fade fade-down o-40 h-10 [--fade:var(--ws)]"
        />
        {/* Fills the tile: a photo, a cat or an emoji covers it. */}
        <span
          className={cn(
            "absolute inset-0 grid place-items-center text-[15px] font-semibold",
            active ? "text-ink" : "text-ink-2",
          )}
        >
          <WorkspaceFace workspace={workspace} />
        </span>
        <span className="absolute -right-0.5 -top-0.5">
          <UnreadBadge count={unread} />
        </span>
        <span className="absolute bottom-0 right-0">
          <NeedsBadge count={needs} />
        </span>
      </Link>
      {tip === undefined || sortable.isDragging ? null : (
        <WorkspaceTip name={workspace.name} tip={tip} />
      )}
    </span>
  );
}

/** The workspaces, in the order their human set by dragging them. */
export function RailWorkspaces({
  workspaces,
  activeWorkspaceId,
  unreadByWorkspace,
  needsByWorkspace,
  opener,
}: {
  workspaces: readonly RailWorkspace[];
  activeWorkspaceId: string | undefined;
  unreadByWorkspace: Readonly<Record<string, number>>;
  needsByWorkspace: Readonly<Record<string, number>>;
  opener: WorkspaceOpener | undefined;
}) {
  // A click still opens a workspace: a drag starts past a few pixels.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const order = useWorkspaceOrder();
  // Set in the very event of the drop: the cache would tell a frame later,
  // and the tiles would snap back before moving.
  const [pending, setPending] = useState<string[] | undefined>(undefined);
  const latest = useRef(0);
  const shown =
    pending === undefined ? workspaces : orderByIds(workspaces, pending);
  const ids = shown.map((workspace) => workspace.id);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over === null || active.id === over.id) return;
    swallowNextClick();
    const next = moveId(ids, String(active.id), String(over.id));
    const ticket = ++latest.current;
    setPending(next);
    order.mutate(next, {
      onSettled: () => {
        if (latest.current === ticket) setPending(undefined);
      },
    });
  };
  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {shown.map((workspace, index) => (
          <WorkspaceTile
            key={workspace.id}
            workspace={workspace}
            active={workspace.id === activeWorkspaceId}
            unread={unreadByWorkspace[workspace.id] ?? 0}
            needs={needsByWorkspace[workspace.id] ?? 0}
            opener={opener}
            tourAnchor={index === 0}
          />
        ))}
      </SortableContext>
    </DndContext>
  );
}
