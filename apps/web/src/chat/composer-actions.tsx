import type { Upload } from "@felis/shared";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { DictateButton } from "../voice/dictate-button.tsx";
import type { useDictation } from "../voice/use-dictation.ts";

/** Under the field: attach, dictate, send. */
export function ComposerActions({
  attach,
  onAttach,
  dictation,
  ready,
  tools,
}: {
  attach: (files: File[]) => void;
  onAttach: ((file: File) => Promise<Upload>) | undefined;
  dictation: ReturnType<typeof useDictation>;
  ready: boolean;
  tools: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {onAttach ? <AttachButton onPick={attach} /> : null}
      {tools}
      <span className="flex-1" />
      {dictation.available ? (
        <DictateButton
          state={dictation.state}
          seconds={dictation.seconds}
          onToggle={dictation.toggle}
        />
      ) : null}
      <SendButton ready={ready} />
    </div>
  );
}

export function DictationError({ message }: { message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <p role="alert" className="text-xs text-danger">
      {message}
    </p>
  );
}

/** The arrow that sends, a light key. */
function SendButton({ ready }: { ready: boolean }) {
  const { t } = useTranslation("chat");
  return (
    <Button
      type="submit"
      size="icon"
      aria-label={t("composer.send")}
      disabled={!ready}
      className="rounded-[10px] md:size-9"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 19V5M6 11l6-6 6 6" />
      </svg>
    </Button>
  );
}

function AttachButton({ onPick }: { onPick: (files: File[]) => void }) {
  const { t } = useTranslation("chat");
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          onPick([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("composer.attach")}
        title={t("composer.attachTitle")}
        onClick={() => input.current?.click()}
        className="text-ink-2"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </Button>
    </>
  );
}
