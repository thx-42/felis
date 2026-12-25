import {
  type DossierEntry,
  type DossierEvent,
  dossierEventSchema,
} from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { amountInput, eventPayload, parseAmount } from "./dossier-format.ts";

function CorrectionFields({
  entryId,
  date,
  amount,
  currency,
  onDate,
  onAmount,
  onCurrency,
}: {
  entryId: string;
  date: string;
  amount: string;
  currency: string;
  onDate: (value: string) => void;
  onAmount: (value: string) => void;
  onCurrency: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label
        className="label flex flex-col gap-[5px] text-xs"
        htmlFor={`correction-date-${entryId}`}
      >
        {t("library.dossiers.actions.date")}
        <Input
          id={`correction-date-${entryId}`}
          type="date"
          className="w-40"
          value={date}
          onChange={(change) => onDate(change.target.value)}
        />
      </label>
      <label
        className="label flex flex-col gap-[5px] text-xs"
        htmlFor={`correction-amount-${entryId}`}
      >
        {t("library.dossiers.actions.amount")}
        <Input
          id={`correction-amount-${entryId}`}
          inputMode="decimal"
          className="w-32"
          value={amount}
          onChange={(change) => onAmount(change.target.value)}
        />
      </label>
      <label
        className="label flex flex-col gap-[5px] text-xs"
        htmlFor={`correction-currency-${entryId}`}
      >
        {t("library.dossiers.actions.currency")}
        <Input
          id={`correction-currency-${entryId}`}
          maxLength={3}
          className="w-20 uppercase"
          value={currency}
          onChange={(change) => onCurrency(change.target.value.toUpperCase())}
        />
      </label>
    </div>
  );
}

/** Lets a manager fix an event's date and amount, then sends the whole event. */
export function DossierCorrection({
  entry,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  entry: DossierEntry;
  pending: boolean;
  error: unknown;
  onSubmit: (event: DossierEvent) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [date, setDate] = useState(entry.date);
  const [amount, setAmount] = useState(
    amountInput(entry.amountMinor, entry.currency),
  );
  const [currency, setCurrency] = useState(entry.currency ?? "EUR");
  const [invalid, setInvalid] = useState(false);
  const edit = (setter: (value: string) => void) => (value: string) => {
    setInvalid(false);
    setter(value);
  };
  const submit = (form: FormEvent<HTMLFormElement>) => {
    form.preventDefault();
    const code = currency.trim().toUpperCase();
    const parsed = parseAmount(amount, code === "" ? null : code);
    const candidate = parsed.ok
      ? {
          ...eventPayload(entry),
          issuer: new FormData(form.currentTarget).get("issuer"),
          reference: new FormData(form.currentTarget).get("reference"),
          date,
          amountMinor: parsed.value,
          currency: parsed.value === null ? null : code,
        }
      : null;
    const checked = dossierEventSchema.safeParse(candidate);
    setInvalid(!checked.success);
    if (checked.success) onSubmit(checked.data);
  };
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 border-line border-t pt-2"
    >
      <div className="flex flex-wrap gap-2">
        {(["issuer", "reference"] as const).map((field) => (
          <label
            htmlFor={`${entry.id}-${field}`}
            key={field}
            className="label text-xs"
          >
            {t(`library.dossiers.actions.${field}`)}
            <Input
              id={`${entry.id}-${field}`}
              name={field}
              defaultValue={entry[field]}
              required
            />
          </label>
        ))}
      </div>
      <CorrectionFields
        entryId={entry.id}
        date={date}
        amount={amount}
        currency={currency}
        onDate={edit(setDate)}
        onAmount={edit(setAmount)}
        onCurrency={edit(setCurrency)}
      />
      {invalid ? (
        <span role="alert" className="text-xs text-danger">
          {t("library.dossiers.actions.invalid")}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(error)}
        </span>
      ) : null}
      <span className="flex gap-[5px]">
        <Button size="sm" type="submit" disabled={pending}>
          {t("library.dossiers.actions.save")}
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={onCancel}>
          {t("library.dossiers.actions.cancel")}
        </Button>
      </span>
    </form>
  );
}
