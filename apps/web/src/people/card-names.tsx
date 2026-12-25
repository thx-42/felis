import type { PersonCardDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { RowButton } from "../kit/row.tsx";
import { Select } from "../ui/select.tsx";
import { peopleError, peopleErrorText } from "./people-errors.ts";
import type { PeopleLookup } from "./people-lookup.ts";
import { useSetCardName } from "./people-queries.ts";

type Save = ReturnType<typeof useSetCardName>;

/** Who the agent is talking to when it uses the name. */
function audienceText(
  audience: string,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string {
  if (audience.startsWith("member:")) {
    const id = audience.slice("member:".length);
    return t("card.nameWith", { name: lookup.nameOf(id) ?? t("card.someone") });
  }
  if (audience.startsWith("role:")) {
    return t("card.roleLabel", { id: audience.slice("role:".length) });
  }
  return t("card.nameOutside");
}

/** A name kept once one leaves the field or presses Enter. */
function NameRow({
  audience,
  value,
  text,
  save,
}: {
  audience: string;
  value: string;
  text: string;
  save: Save;
}) {
  const { t } = useTranslation("people");
  const [draft, setDraft] = useState(value);
  const keep = () => {
    const next = draft.trim();
    if (next === "") setDraft(value);
    else if (next !== value) save.mutate({ audience, value: next });
  };
  return (
    <label className="m-row m-fdr">
      <span className="m-tx">
        {t("card.nameValue")}
        <p>{text}</p>
      </span>
      <input
        value={draft}
        maxLength={200}
        placeholder={t("card.namePlaceholder")}
        autoComplete="off"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) keep();
        }}
      />
    </label>
  );
}

function OtherNameDialog({
  options,
  save,
  onClose,
}: {
  options: readonly { id: string; label: string }[];
  save: Save;
  onClose: () => void;
}) {
  const { t } = useTranslation("people");
  const [audience, setAudience] = useState(options[0]?.id ?? "external");
  const [value, setValue] = useState("");
  return (
    <FormDialog
      single
      title={t("card.nameOther")}
      submitLabel={t("card.nameSave")}
      canSubmit={value.trim() !== ""}
      state={{
        isPending: save.isPending,
        error: save.error ? peopleError(save.error, t) : null,
      }}
      onSubmit={() =>
        save.mutate({ audience, value: value.trim() }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <Select
        label={t("card.audience")}
        value={audience}
        options={options}
        onChange={setAudience}
      />
      <NameField
        label={t("card.namePlaceholder")}
        value={value}
        maxLength={200}
        onChange={setValue}
      />
    </FormDialog>
  );
}

/** What the agent calls them, and another name for someone in particular. */
export function CardNames({
  workspaceId,
  card,
  lookup,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  lookup: PeopleLookup;
}) {
  const { t } = useTranslation("people");
  const save = useSetCardName(workspaceId, card.id);
  const [adding, setAdding] = useState(false);
  const names = card.names.length
    ? card.names
    : [{ audience: "external", value: "" }];
  const options = [
    { id: "external", label: t("card.external") },
    ...lookup.members
      .filter((member) => !member.retired)
      .map((member) => ({
        id: `member:${member.id}`,
        label: member.displayName,
      })),
  ].filter((one) => !names.some((name) => name.audience === one.id));
  return (
    <>
      {names.map((name) => (
        <NameRow
          key={`${name.audience}:${name.value}`}
          audience={name.audience}
          value={name.value}
          text={audienceText(name.audience, lookup, t)}
          save={save}
        />
      ))}
      {options.length > 0 ? (
        <RowButton
          title={t("card.nameOther")}
          onClick={() => setAdding(true)}
        />
      ) : null}
      {save.isError && !adding ? (
        <p role="alert" className="m-err">
          {peopleErrorText(save.error, t)}
        </p>
      ) : null}
      {adding ? (
        <OtherNameDialog
          options={options}
          save={save}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </>
  );
}
