import type { PersonCardDetail } from "@felis/shared";
import {
  type FormEvent,
  Fragment,
  type RefObject,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { peopleErrorText } from "./people-errors.ts";
import type { PeopleLookup } from "./people-lookup.ts";
import { useAddFact } from "./people-queries.ts";

function FactRow({ fact }: { fact: PersonCardDetail["facts"][number] }) {
  return (
    <div className="flex min-h-[52px] flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2.5">
      <span className="w-[130px] flex-none text-sm text-ink-3">{fact.key}</span>
      <span className="min-w-0 flex-1 text-sm wrap-anywhere">{fact.value}</span>
      <span className="text-xs text-ink-3">{fact.source}</span>
    </div>
  );
}

function Aliases({ card }: { card: PersonCardDetail }) {
  const { t } = useTranslation("people");
  if (card.aliases.length === 0) return null;
  return (
    <p className="text-[13px] text-ink-3">
      {t("card.alsoCalled")}{" "}
      {card.aliases.map((alias, index) => (
        <Fragment key={alias.name}>
          {index > 0 ? ", " : null}
          <span className={cn(!alias.confirmed && "text-warn")}>
            {alias.name}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

function FactForm({
  workspaceId,
  cardId,
  source,
  inputRef,
}: {
  workspaceId: string;
  cardId: string;
  source: string;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslation("people");
  const add = useAddFact(workspaceId, cardId);
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [asked, setAsked] = useState(false);
  const valid = key.trim() !== "" && value.trim() !== "";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || add.isPending) return;
    setAsked(false);
    add.mutate(
      {
        key: key.trim(),
        value: value.trim(),
        source,
        confidence: 100,
      },
      {
        onSuccess: (result) => {
          setKey((now) => (now === key ? "" : now));
          setValue((now) => (now === value ? "" : now));
          setAsked(result.kind === "question");
        },
      },
    );
  };
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
    >
      <label className="label flex flex-col gap-1">
        {t("card.factKey")}
        <input
          ref={inputRef}
          className="input"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={t("card.factKeyPlaceholder")}
          autoComplete="off"
        />
      </label>
      <label className="label flex flex-col gap-1">
        {t("card.factValue")}
        <input
          className="input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t("card.factValuePlaceholder")}
          autoComplete="off"
        />
      </label>
      <p className="t3 text-xs">{t("card.factSourceHint", { source })}</p>
      <Button
        type="submit"
        variant="accent"
        className="self-start"
        disabled={!valid || add.isPending}
      >
        {t("card.factAdd")}
      </Button>
      {add.isError ? (
        <p role="alert" className="text-sm text-danger">
          {peopleErrorText(add.error, t)}
        </p>
      ) : null}
      {asked ? (
        <p role="status" className="t3 text-xs">
          {t("card.factAsked")}
        </p>
      ) : null}
    </form>
  );
}

/** The Infos tab: the facts, the empty-card note, and the add-fact form. */
export function CardInfos({
  workspaceId,
  card,
  lookup,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  lookup: PeopleLookup;
}) {
  const { t } = useTranslation("people");
  const keyRef = useRef<HTMLInputElement>(null);
  const source = t("card.factSource", {
    name: lookup.selfName || t("card.me"),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-3">
        {card.facts.length === 0 ? (
          <div className="card card-pad flex max-w-[560px] flex-col gap-2">
            <h2 className="text-sm font-semibold">{t("card.emptyTitle")}</h2>
            <p className="t2 text-[13px] leading-relaxed">
              {t("card.emptyBody", { name: card.name })}
            </p>
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => keyRef.current?.focus()}
            >
              {t("card.addInfo")}
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {card.facts.map((fact) => (
              <FactRow key={fact.id} fact={fact} />
            ))}
          </div>
        )}
        <Aliases card={card} />
      </div>
      <FactForm
        workspaceId={workspaceId}
        cardId={card.id}
        source={source}
        inputRef={keyRef}
      />
    </div>
  );
}
