import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/** At most this many pages are drawn: a longer file opens in full. */
const maxPages = 20;
const sharpWidth = 900;

async function drawPages(
  url: string,
  into: HTMLElement,
  signal: AbortSignal,
): Promise<number> {
  // Loaded on demand: pdf.js stays out of the app's first download.
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ url, withCredentials: true });
  const pdf = await task.promise;
  try {
    // Sharp once enlarged too.
    const width = Math.max(into.clientWidth, sharpWidth);
    const ratio = window.devicePixelRatio || 1;
    for (let index = 1; index <= Math.min(pdf.numPages, maxPages); index++) {
      if (signal.aborted) break;
      const page = await pdf.getPage(index);
      // Another file may have been opened meanwhile: its pages own the box now.
      if (signal.aborted) break;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: (width / base.width) * ratio,
      });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.className = "m-pgc";
      into.append(canvas);
      await page.render({ canvas, viewport }).promise;
    }
    return pdf.numPages;
  } finally {
    void task.destroy();
  }
}

/**
 * A PDF's pages drawn in the page by pdf.js: the same in every browser and in
 * the Mac app, which has no PDF viewer of its own.
 */
export function PdfPages({ url, name }: { url: string; name: string }) {
  const { t } = useTranslation("rooms");
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [pages, setPages] = useState(0);
  useEffect(() => {
    const into = box.current;
    if (!into) return;
    const controller = new AbortController();
    into.replaceChildren();
    setState("loading");
    drawPages(url, into, controller.signal)
      .then((count) => {
        if (controller.signal.aborted) return;
        setPages(count);
        setState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("failed");
      });
    return () => controller.abort();
  }, [url]);
  return (
    <div className="flex flex-col gap-[13px]">
      <div
        ref={box}
        role="img"
        aria-label={t("library.files.preview", { name })}
        className="flex flex-col gap-[13px]"
      />
      {state === "loading" ? (
        <p className="t3 text-sm">{t("library.files.sheet.pdfLoading")}</p>
      ) : null}
      {state === "failed" ? (
        <p role="alert" className="text-sm text-danger">
          {t("library.files.sheet.pdfFailed")}{" "}
          <a href={url} target="_blank" rel="noreferrer">
            {t("library.files.sheet.openFile")}
          </a>
        </p>
      ) : null}
      {pages > maxPages ? (
        <p className="t3 text-sm">
          {t("library.files.sheet.pdfMore", { count: maxPages, total: pages })}
        </p>
      ) : null}
    </div>
  );
}
