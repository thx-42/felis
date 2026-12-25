import type { PersonCardDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { RowButton } from "../kit/row.tsx";
import { CardNames } from "./card-names.tsx";
import { CardAliases, CardFacts } from "./card-sources.tsx";
import { peopleError } from "./people-errors.ts";
import type { PeopleLookup } from "./people-lookup.ts";
import { useAddFact } from "./people-queries.ts";

/** A fact written by hand: what it is, and its value. */
function NewFactDialog({
  workspaceId,
  cardId,
  source,
  onClose,
  onAsked,
}: {
  workspaceId: string;
  cardId: string;
  source: string;
  onClose: () => void;
  /** Something else was known already: the question is asked instead. */
  onAsked: (asked: boolean) => void;
}) {
  const { t } = useTranslation("people");
  const add = useAddFact(workspaceId, cardId);
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const submit = () =>
    add.mutate(
      { key: key.trim(), value: value.trim(), source, confidence: 100 },
      {
        onSuccess: (result) => {
          onAsked(result.kind === "question");
          onClose();
        },
      },
    );
  return (
    <FormDialog
      single
      title={t("card.addInfo")}
      submitLabel={t("card.factAdd")}
      canSubmit={key.trim() !== "" && value.trim() !== ""}
      state={{
        isPending: add.isPending,
        error: add.error ? peopleError(add.error, t) : null,
      }}
      onSubmit={submit}
      onClose={onClose}
    >
      <NameField
        label={t("card.factKeyPlaceholder")}
        value={key}
        maxLength={100}
        onChange={setKey}
      />
      <NameField
        label={t("card.factValuePlaceholder")}
        value={value}
        maxLength={2000}
        onChange={setValue}
      />
    </FormDialog>
  );
}

/** What the agents know of the card, what to call them, and a fact to add. */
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
  const [adding, setAdding] = useState(false);
  const [asked, setAsked] = useState(false);
  const source = t("card.factSource", {
    name: lookup.selfName || t("card.me"),
  });
  const empty = card.facts.length === 0 && card.aliases.length === 0;
  return (
    <>
      <h3 className="m-sub">{t("card.know")}</h3>
      <div className="m-box">
        {empty ? (
          <div className="m-row">
            <span className="m-tx">
              {t("card.emptyTitle")}
              <p>{t("card.emptyBody", { name: card.name })}</p>
            </span>
          </div>
        ) : null}
        <CardFacts workspaceId={workspaceId} card={card} />
        <CardAliases card={card} />
        <CardNames workspaceId={workspaceId} card={card} lookup={lookup} />
        <RowButton
          title={t("card.addInfo")}
          onClick={() => {
            setAsked(false);
            setAdding(true);
          }}
        />
      </div>
      {asked ? (
        <p role="status" className="m-note">
          {t("card.factAsked")}
        </p>
      ) : null}
      {adding ? (
        <NewFactDialog
          workspaceId={workspaceId}
          cardId={card.id}
          source={source}
          onClose={() => setAdding(false)}
          onAsked={setAsked}
        />
      ) : null}
    </>
  );
}
