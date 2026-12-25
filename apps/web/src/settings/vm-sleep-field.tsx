import type { VmAccount } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";
import { parseWhole } from "./limits-model.ts";
import { useUpdateVmAccount } from "./vm-queries.ts";

/** Hours with no project on before a rented server sleeps (D-165), saved on leaving the field. */
export function VmSleepField({
  workspaceId,
  account,
}: {
  workspaceId: string;
  account: VmAccount;
}) {
  const { t } = useTranslation("settings");
  const update = useUpdateVmAccount(workspaceId);
  const [text, setText] = useState(String(account.sleepAfterHours));
  useEffect(
    () => setText(String(account.sleepAfterHours)),
    [account.sleepAfterHours],
  );
  const parsed = parseWhole(text);
  const valid = typeof parsed === "number" && parsed <= 720;
  const commit = () => {
    if (!valid || parsed === account.sleepAfterHours) return;
    update.mutate({ id: account.id, sleepAfterHours: parsed });
  };
  return (
    <span className="flex flex-col items-end gap-[5px]">
      <span className="flex items-center gap-2">
        <span className="t3 text-xs">{t("vm.sleepAfter")}</span>
        <Input
          aria-label={t("vm.sleepAfter")}
          aria-invalid={!valid}
          inputMode="numeric"
          className="w-16 text-right"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      </span>
      {update.isError ? (
        <span role="alert" className="text-xs text-danger">
          {errorText(update.error)}
        </span>
      ) : null}
    </span>
  );
}
