import type { ArtifactFile } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { download, fileStem, zipDesign } from "./code-export.ts";
import { pngName, type Scale } from "./png-export.ts";

/** Draws a board as a PNG, in its own frame. */
export type DrawPng = (
  board: string,
  scale: Scale,
) => Promise<Uint8Array<ArrayBuffer>>;

type Row = {
  key: string;
  title: string;
  hint: string;
  disabled?: boolean;
  onSelect: () => void;
};

type RowArgs = {
  t: TFunction<"artifacts">;
  title: string;
  file: string | undefined;
  source: string | undefined;
  files: ArtifactFile[];
  boards: string[];
  png: DrawPng;
  run: (work: () => Promise<void> | void) => Promise<void>;
};

function rowsOf({
  t,
  title,
  file,
  source,
  files,
  boards,
  png,
  run,
}: RowArgs): Row[] {
  const stem = fileStem(title);
  const boardPng = (scale: Scale) => () =>
    void run(async () => {
      if (file === undefined) return;
      const bytes = await png(file, scale);
      download(`${stem}-${pngName(file, scale)}`, bytes, "image/png");
    });
  const allWithPng = () =>
    void run(async () => {
      const images = [];
      for (const board of boards) {
        images.push({
          path: `png/${pngName(board, 2)}`,
          bytes: await png(board, 2),
        });
      }
      download(`${stem}.zip`, zipDesign(files, images), "application/zip");
    });
  return [
    {
      key: "png1",
      title: t("design.export.png", { scale: 1 }),
      hint: t("design.export.png1"),
      disabled: file === undefined,
      onSelect: boardPng(1),
    },
    {
      key: "png2",
      title: t("design.export.png", { scale: 2 }),
      hint: t("design.export.png2"),
      disabled: file === undefined,
      onSelect: boardPng(2),
    },
    {
      key: "web",
      title: t("design.export.web"),
      hint: t("design.export.webHint"),
      disabled: source === undefined,
      onSelect: () =>
        void run(() => {
          download(file ?? "index.html", source ?? "", "text/html");
        }),
    },
    {
      key: "all",
      title: t("design.export.all"),
      hint: t("design.export.allHint"),
      onSelect: () =>
        void run(() => {
          download(`${stem}.zip`, zipDesign(files), "application/zip");
        }),
    },
    {
      key: "allPng",
      title: t("design.export.allPng"),
      hint: t("design.export.allPngHint"),
      onSelect: allWithPng,
    },
  ];
}

function ExportSheet({
  rows,
  failed,
  onClose,
}: {
  rows: Row[];
  failed: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <Sheet title={t("design.codePanel.export")} onClose={onClose}>
      {failed === undefined ? null : (
        <p role="alert" className="m-exportfail">
          {failed}
        </p>
      )}
      <div className="m-box">
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            className="m-row"
            disabled={row.disabled === true}
            onClick={row.onSelect}
          >
            <span className="m-tx">
              {row.title}
              <p>{row.hint}</p>
            </span>
            <Icon name="down2" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/**
 * Takes the design out: the board at hand as PNG (1× or 2×) or HTML, or
 * every file in a zip, with each board's PNG if asked.
 */
export function ExportMenu({
  title,
  file,
  source,
  files,
  boards,
  png,
  className = "m-bt",
}: Omit<RowArgs, "t" | "run"> & { className?: string }) {
  const { t } = useTranslation("artifacts");
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const run = async (work: () => Promise<void> | void) => {
    setFailed(undefined);
    try {
      await work();
      setOpen(false);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    }
  };
  const rows = rowsOf({ t, title, file, source, files, boards, png, run });
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {t("design.codePanel.export")}
      </button>
      {open ? (
        <ExportSheet
          rows={rows}
          failed={failed}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
