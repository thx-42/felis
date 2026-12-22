import type { DocumentDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { documentFileUrl } from "./document-queries.ts";
import { ReadingSteps } from "./file-progress.tsx";
import { Highlight } from "./highlight.tsx";
import { PdfPages } from "./pdf-pages.tsx";
import type { LibraryScope } from "./queries.ts";

/** The file itself can be shown, classified or not. */
export function isReadable(status: DocumentDetail["status"]): boolean {
  return status !== "pending" && status !== "failed";
}

function isPdf(doc: DocumentDetail): boolean {
  return (
    doc.mediaType.startsWith("application/pdf") ||
    doc.name.toLowerCase().endsWith(".pdf")
  );
}

function ReadText({ text, query }: { text: string | null; query: string }) {
  return (
    <div className="w-full max-w-[560px] rounded-sm border border-line bg-surface p-8 text-sm leading-relaxed shadow-soft whitespace-pre-wrap">
      <Highlight text={text ?? ""} query={query} />
    </div>
  );
}

/** The centre column: the file itself, or its read text when the browser cannot show it. */
export function FilePreview({
  scope,
  doc,
  query,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  query: string;
}) {
  const { t } = useTranslation("rooms");
  if (!isReadable(doc.status)) {
    return (
      <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 bg-panel p-7">
        <div className="w-full max-w-[560px]">
          <ReadingSteps scope={scope} doc={doc} />
        </div>
      </div>
    );
  }
  const src = documentFileUrl(scope, doc.path);
  if (doc.mediaType.startsWith("image/")) {
    return (
      <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 bg-panel p-7">
        <img
          src={src}
          alt={doc.name}
          className="max-h-[70vh] max-w-full rounded-sm object-contain shadow-soft"
        />
      </div>
    );
  }
  // The public demo has no PDF to draw: it gives a page made from the reading.
  if (src.startsWith("data:text/html")) {
    return (
      <iframe
        src={src}
        title={t("library.files.preview", { name: doc.name })}
        className="h-[70vh] w-full border-0 bg-surface"
      />
    );
  }
  if (isPdf(doc)) {
    return (
      <div className="bg-panel p-4">
        <div className="mx-auto w-full max-w-[560px]">
          <PdfPages url={src} name={doc.name} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-start gap-3 bg-panel p-7">
      <ReadText text={doc.text} query={query} />
    </div>
  );
}
