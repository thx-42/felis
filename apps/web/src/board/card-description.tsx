import { toggleChecklistItem } from "@felis/shared";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Streamdown } from "streamdown";
import { markdownRehypePlugins } from "../chat/markdown-plugins.ts";
import { Box } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { MarkdownEditor } from "../library/markdown-editor.tsx";
import { stepsOf, withStep } from "./card-steps.ts";

function Notes({ text }: { text: string }) {
  return (
    <div className="streamdown mb-[13px] min-w-0 text-[15px] leading-[1.5] text-ink-2">
      <Streamdown rehypePlugins={markdownRehypePlugins} mode="static" skipHtml>
        {text}
      </Streamdown>
    </div>
  );
}

function Editor({
  value,
  onChange,
  onSave,
  onCancel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="grid gap-2">
      <MarkdownEditor
        label={t("board.card.description.label")}
        value={value}
        onChange={onChange}
        preview={(draft) => <Notes text={draft} />}
      />
      <div className="m-flx">
        <button type="button" className="m-bt m-go m-sm" onClick={onSave}>
          {t("board.card.description.save")}
        </button>
        <button type="button" className="m-bt m-sm" onClick={onCancel}>
          {t("board.card.description.cancel")}
        </button>
      </div>
    </div>
  );
}

function NewStep({ onAdd }: { onAdd: (text: string) => void }) {
  const { t } = useTranslation("rooms");
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) onAdd(text.trim());
    setText("");
  };
  return (
    <form className="m-row" onSubmit={submit}>
      <Icon name="plus" className="mx-px flex-none text-ink-3" />
      <input
        className="m-gin"
        aria-label={t("board.card.addStep")}
        placeholder={t("board.card.addStep")}
        value={text}
        maxLength={300}
        onChange={(event) => setText(event.target.value)}
      />
    </form>
  );
}

/** A card's steps, tickable, over its notes; both are one Markdown text, edited as such. */
export function CardDescription({
  description,
  onChange,
  onDraft,
}: {
  description: string;
  onChange: (description: string) => void;
  /** What is being written and not saved yet, so that closing keeps it. */
  onDraft?: (draft: string | null) => void;
}) {
  const { t } = useTranslation("rooms");
  const [draft, setDraft] = useState<string>();
  const { steps, notes } = stepsOf(description);
  useEffect(() => {
    onDraft?.(draft === undefined || draft === description ? null : draft);
  }, [draft, description, onDraft]);
  if (draft !== undefined)
    return (
      <Editor
        value={draft}
        onChange={setDraft}
        onSave={() => {
          onChange(draft);
          setDraft(undefined);
        }}
        onCancel={() => setDraft(undefined)}
      />
    );
  return (
    <>
      <div className="m-flx">
        <h3 className="m-sub m-gr">{t("board.card.steps")}</h3>
        <button
          type="button"
          className="text-sm text-accent"
          onClick={() => setDraft(description)}
        >
          {t("board.card.description.edit")}
        </button>
      </div>
      <Box>
        {steps.map(({ key, text, done }, index) => (
          <label key={key} className="m-row cursor-pointer">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={done}
              onChange={() => onChange(toggleChecklistItem(description, index))}
            />
            <span className={cn("m-ckb", done && "m-f")}>
              {done ? <Icon name="ok" /> : null}
            </span>
            <span className="m-tx">{text}</span>
          </label>
        ))}
        <NewStep onAdd={(text) => onChange(withStep(description, text))} />
      </Box>
      {notes ? <Notes text={notes} /> : null}
    </>
  );
}
