import type { DocumentDetail } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { documentFileUrl } from "./document-queries.ts";
import { FileStatusNotice, isReadable } from "./file-status.tsx";
import { Highlight } from "./highlight.tsx";
import type { LibraryScope } from "./queries.ts";

type FileResource =
  | { state: "loading" }
  | { state: "ready"; url: string }
  | { state: "failed" };

function isPdf(doc: DocumentDetail): boolean {
  return (
    doc.mediaType.startsWith("application/pdf") ||
    doc.name.toLowerCase().endsWith(".pdf")
  );
}

/** Loads the raw file as a blob, so the browser and the demo speak to the same URL. */
function useFileUrl(src: string): FileResource {
  const [resource, setResource] = useState<FileResource>({ state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setResource({ state: "loading" });
    void fetch(src, {
      credentials: "same-origin",
      headers: { "accept-language": currentLocale() },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setResource({ state: "ready", url: objectUrl });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResource({ state: "failed" });
      });
    return () => {
      controller.abort();
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);
  return resource;
}

function PreviewNotice({ failed }: { failed: boolean }) {
  const { t } = useTranslation(["rooms", "common"]);
  return (
    <div className="flex min-h-[240px] items-center justify-center bg-panel p-3 text-center @min-[1080px]:p-6">
      <p
        role={failed ? "alert" : undefined}
        className={failed ? "text-sm text-danger" : "t2 text-sm"}
      >
        {t(failed ? "library.files.previewFailed" : "common:loading")}
      </p>
    </div>
  );
}

function ImagePreview({ src, name }: { src: string; name: string }) {
  const resource = useFileUrl(src);
  if (resource.state !== "ready") {
    return <PreviewNotice failed={resource.state === "failed"} />;
  }
  return (
    <div className="flex min-h-[240px] items-center justify-center bg-panel p-3 @min-[1080px]:p-6">
      <img
        src={resource.url}
        alt={name}
        className="max-w-full rounded-sm object-contain shadow-soft"
      />
    </div>
  );
}

function PdfPreview({ src, title }: { src: string; title: string }) {
  const resource = useFileUrl(src);
  if (resource.state !== "ready") {
    return <PreviewNotice failed={resource.state === "failed"} />;
  }
  return (
    <div className="flex min-h-[240px] items-center justify-center bg-panel p-3 @min-[1080px]:p-6">
      <iframe
        src={resource.url}
        title={title}
        className="h-[70vh] max-h-[560px] min-h-[240px] w-full max-w-[560px] rounded-sm border border-line bg-surface"
      />
    </div>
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
      <div className="flex min-h-[240px] items-center justify-center gap-3 bg-panel p-7">
        <FileStatusNotice status={doc.status} />
      </div>
    );
  }
  const src = documentFileUrl(scope, doc.path);
  if (doc.mediaType.startsWith("image/")) {
    return <ImagePreview src={src} name={doc.name} />;
  }
  if (isPdf(doc)) {
    return (
      <PdfPreview
        src={src}
        title={t("library.files.preview", { name: doc.name })}
      />
    );
  }
  return (
    <div className="flex min-h-[240px] items-center justify-start gap-3 bg-panel p-7">
      <ReadText text={doc.text} query={query} />
    </div>
  );
}
