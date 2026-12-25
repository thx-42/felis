import { type DragEvent, type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { Dither } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useAddDocuments } from "./document-queries.ts";
import type { LibraryScope } from "./queries.ts";

const asks = ["amount", "date", "person"] as const;

const carriesFiles = (event: DragEvent) =>
  event.dataTransfer.types.includes("Files");

/** Files dropped anywhere on what it holds are added. */
export function DropArea({
  scope,
  children,
}: {
  scope: LibraryScope;
  children: ReactNode;
}) {
  const add = useAddDocuments(scope);
  const [over, setOver] = useState(false);
  const drop = (event: DragEvent) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    setOver(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) add.mutate(files);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the « Add » button does the same from the keyboard
    <div
      className={cn("m-drop", over && "m-near")}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={drop}
    >
      {add.isError ? (
        <p role="alert" className="m-err">
          {errorText(add.error)}
        </p>
      ) : null}
      {children}
    </div>
  );
}

/** The cat behind a few papers, which rise when a file comes near. */
function Papers() {
  return (
    <div className="m-papers" aria-hidden="true">
      <FelisCat size={76} />
      <span>PDF</span>
      <span>
        <Icon name="art" />
      </span>
      <span>DOC</span>
    </div>
  );
}

/** Nothing filed yet: where to drop files, and what they will be good for. */
export function FilesWelcome({ scope }: { scope: LibraryScope }) {
  const { t } = useTranslation("rooms");
  const input = useRef<HTMLInputElement>(null);
  const add = useAddDocuments(scope);
  return (
    <section className="m-welcome">
      <Dither />
      <Papers />
      <h2>{t("library.files.welcome.title")}</h2>
      <p>{t("library.files.welcome.text")}</p>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={t("library.files.welcome.choose")}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) add.mutate(files);
        }}
      />
      <Button
        variant="secondary"
        disabled={add.isPending}
        onClick={() => input.current?.click()}
      >
        {add.isPending
          ? t("library.files.adding")
          : t("library.files.welcome.choose")}
      </Button>
      {add.isError ? (
        <p role="alert" className="m-err">
          {errorText(add.error)}
        </p>
      ) : null}
      <div className="m-fasks">
        <small>{t("library.files.welcome.then")}</small>
        <ul>
          {asks.map((ask) => (
            <li key={ask}>{t(`library.files.welcome.asks.${ask}`)}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
