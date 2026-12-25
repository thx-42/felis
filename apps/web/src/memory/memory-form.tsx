import {
  type MemoryConfidence,
  type MemoryType,
  type MemoryView,
  memoryTypes,
  type SaveMemory,
} from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { expiryDay, expiryIso } from "./expiry.ts";

const confidences = ["sure", "likely", "guess"] as const;

function ExpiryField(props: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <label className="label flex flex-col gap-[5px]">
      {t("memory.expires")}
      <input
        type="date"
        className="input"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </label>
  );
}

/** A memory being written or corrected, in place. */
export function MemoryForm({
  ownerMemberId,
  initial,
  saving,
  onSave,
  onCancel,
}: {
  ownerMemberId: string | null;
  initial?: MemoryView | undefined;
  saving: boolean;
  onSave: (data: SaveMemory) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [text, setText] = useState(initial?.text ?? "");
  const [type, setType] = useState<MemoryType>(initial?.type ?? "permanent");
  const [confidence, setConfidence] = useState<MemoryConfidence>(
    initial?.confidence ?? "likely",
  );
  const [expires, setExpires] = useState(expiryDay(initial?.expiresAt ?? null));
  const ready = text.trim() !== "" && (type !== "temporary" || expires !== "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    onSave({
      ownerMemberId,
      type,
      confidence: type === "inferred" ? confidence : null,
      pinned: initial?.pinned ?? false,
      text: text.trim(),
      expiresAt: type === "temporary" ? expiryIso(expires) : null,
    });
  };
  return (
    <form className="m-pan flex flex-col gap-[13px]" onSubmit={submit}>
      <label className="label flex flex-col gap-[5px]">
        {t("memory.text")}
        <textarea
          className="textarea min-h-20 py-2"
          maxLength={500}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <div className="label flex flex-col gap-[5px]">
          {t("memory.type")}
          <Select
            label={t("memory.type")}
            value={type}
            options={memoryTypes.map((entry) => ({
              id: entry,
              label: t(`memory.types.${entry}`),
            }))}
            onChange={(id) =>
              setType(memoryTypes.find((entry) => entry === id) ?? "permanent")
            }
          />
        </div>
        {type === "inferred" ? (
          <div className="label flex flex-col gap-[5px]">
            {t("memory.confidence")}
            <Select
              label={t("memory.confidence")}
              value={confidence}
              options={confidences.map((entry) => ({
                id: entry,
                label: t(`memory.confidences.${entry}`),
              }))}
              onChange={(id) =>
                setConfidence(
                  confidences.find((entry) => entry === id) ?? "likely",
                )
              }
            />
          </div>
        ) : null}
        {type === "temporary" ? (
          <ExpiryField value={expires} onChange={setExpires} />
        ) : null}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="submit" variant="accent" disabled={!ready || saving}>
          {t("memory.save")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("memory.cancel")}
        </Button>
      </div>
    </form>
  );
}
