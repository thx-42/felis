import type { PersonCardDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { peopleErrorText } from "./people-errors.ts";
import type { PeopleLookup } from "./people-lookup.ts";
import { useSetCardName } from "./people-queries.ts";

function audienceLabel(
  audience: string,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string {
  if (audience === "external") return t("card.external");
  if (audience.startsWith("member:")) {
    const id = audience.slice("member:".length);
    return lookup.nameOf(id) ?? t("card.someone");
  }
  if (audience.startsWith("role:")) {
    return t("card.roleLabel", {
      id: audience.slice("role:".length),
    });
  }
  return audience;
}

/** The « Comment l'appeler » tab: one name per audience, and the form. */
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
  const [audience, setAudience] = useState("external");
  const [value, setValue] = useState("");
  const options = [
    { id: "external", label: t("card.external") },
    ...lookup.members
      .filter((member) => !member.retired)
      .map((member) => ({
        id: `member:${member.id}`,
        label: member.displayName,
      })),
  ];
  const valid = audience !== "" && value.trim() !== "";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || save.isPending) return;
    save.mutate(
      { audience, value: value.trim() },
      { onSuccess: () => setValue((now) => (now === value ? "" : now)) },
    );
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-2">
        {card.names.length === 0 ? (
          <p className="t3 text-[13px]">{t("card.namesEmpty")}</p>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {card.names.map((name) => (
              <div
                key={name.audience}
                className="flex items-baseline gap-3 px-3.5 py-2.5 text-sm"
              >
                <span className="w-[150px] flex-none text-[13px] text-ink-3">
                  {audienceLabel(name.audience, lookup, t)}
                </span>
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {name.value}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <form
        onSubmit={submit}
        className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      >
        <div className="flex flex-col gap-1">
          <span className="label">{t("card.audience")}</span>
          <Select
            label={t("card.audience")}
            value={audience}
            options={options}
            onChange={(id) => setAudience(id)}
          />
        </div>
        <label className="label flex flex-col gap-1">
          {t("card.nameValue")}
          <input
            className="input"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={t("card.namePlaceholder")}
            autoComplete="off"
          />
        </label>
        <Button
          type="submit"
          variant="accent"
          className="self-start"
          disabled={!valid || save.isPending}
        >
          {t("card.nameSave")}
        </Button>
        {save.isError ? (
          <p role="alert" className="text-sm text-danger">
            {peopleErrorText(save.error, t)}
          </p>
        ) : null}
      </form>
    </div>
  );
}
