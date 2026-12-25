import type { Canvas, CanvasPage } from "@felis/shared";
import { useReactFlow } from "@xyflow/react";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { Icon } from "./design-icons.tsx";
import {
  addPage,
  boardsOn,
  type Layout,
  maxPages,
  removePage,
  renamePage,
} from "./design-pages.ts";
import { useInHeader } from "./header-slot.tsx";

export type PageMenuProps = {
  title: string;
  canvas: Canvas;
  /** The page open; none for a design without pages. */
  page: CanvasPage | undefined;
  editable: boolean;
  onPage: (id: string) => void;
  onLayout: (layout: Layout) => void;
};

type Menu = PageMenuProps & {
  t: TFunction<"artifacts">;
  onRename: () => void;
};

const pageEntries = ({ canvas, page, onPage }: Menu): MenuEntry[] =>
  (canvas.pages ?? []).map((each) => ({
    id: `page-${each.id}`,
    label: each.name,
    current: each.id === page?.id,
    onSelect: () => onPage(each.id),
  }));

/** Adding, renaming and removing pages; a page leaves only once empty. */
function changeEntries(menu: Menu): MenuEntry[] {
  const { t, canvas, page, onPage, onLayout, onRename } = menu;
  const add: MenuEntry = {
    label: t("design.pageNew"),
    disabled: (canvas.pages?.length ?? 0) >= maxPages,
    onSelect: () => {
      const added = addPage(canvas, (number) =>
        t("design.pageName", { number }),
      );
      onLayout(added.layout);
      onPage(added.page);
    },
  };
  if (!page) return [add];
  const filled = boardsOn(canvas, page.id).length > 0;
  return [
    add,
    { label: t("design.pageRename"), onSelect: onRename },
    {
      label: t("design.pageDelete"),
      danger: true,
      disabled: filled,
      title: filled ? t("design.pageNotEmpty") : undefined,
      onSelect: () => onLayout(removePage(canvas, page.id)),
    },
  ];
}

/** The pages, what changes them, then the open page's boards to go to. */
function entriesOf(menu: Menu, goTo: (file: string) => void): MenuEntry[] {
  const boards: MenuEntry[] = boardsOn(menu.canvas, menu.page?.id).map(
    (board) => ({
      id: `board-${board.file}`,
      label: board.title,
      onSelect: () => goTo(board.file),
    }),
  );
  const groups = [
    pageEntries(menu),
    menu.editable ? changeEntries(menu) : [],
    boards,
  ].filter((group) => group.length > 0);
  return groups.flatMap((group, index) =>
    index === 0 ? group : [{ separator: `group-${index}` }, ...group],
  );
}

function RenamePage({
  page,
  onSubmit,
  onClose,
}: {
  page: CanvasPage;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const [name, setName] = useState(page.name);
  return (
    <FormDialog
      title={t("design.pageRename")}
      submitLabel={t("design.pageRename")}
      canSubmit={name.trim() !== ""}
      // A refused save shows over the canvas, like every other.
      state={{ isPending: false, error: null }}
      onSubmit={() => {
        onSubmit(name.trim());
        onClose();
      }}
      onClose={onClose}
    >
      <NameField
        label={t("design.pageNameLabel")}
        value={name}
        onChange={setName}
        maxLength={60}
      />
    </FormDialog>
  );
}

/**
 * The design's name and the page open, with the menu of its pages (D-271)
 * and of the boards of the one shown.
 */
export function PageMenu(props: PageMenuProps) {
  const { title, canvas, page, editable, onLayout } = props;
  const { t } = useTranslation("artifacts");
  const flow = useReactFlow();
  const [renaming, setRenaming] = useState(false);
  // The artifact's header already shows the design's name.
  const inHeader = useInHeader();
  const goTo = (file: string) =>
    void flow.fitView({ nodes: [{ id: file }], padding: 0.2 });
  // Nothing to choose: a single board that may not get a second page.
  if (!page && !editable && canvas.boards.length < 2) {
    return inHeader ? null : (
      <span className="truncate text-[15px] font-medium">{title}</span>
    );
  }
  const onRename = () => setRenaming(true);
  return (
    <>
      <ButtonMenu
        label={t("design.pages")}
        className="m-thp min-w-0"
        entries={entriesOf({ ...props, t, onRename }, goTo)}
      >
        {inHeader ? (
          <span className="truncate">{page?.name ?? t("design.pages")}</span>
        ) : (
          <>
            <span className="truncate">{title}</span>
            {page ? (
              <span className="truncate" style={{ color: "var(--ink-3)" }}>
                / {page.name}
              </span>
            ) : null}
          </>
        )}
        <Icon name="chevron" size={14} />
      </ButtonMenu>
      {renaming && page ? (
        <RenamePage
          page={page}
          onSubmit={(name) => onLayout(renamePage(canvas, page.id, name))}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </>
  );
}
