import { useTranslation } from "react-i18next";
import { errorText } from "./errors.ts";
import { useAddFreeModels } from "./subscription-queries.ts";

/** OpenCode's free models: what they cost instead of money, then one button. */
export function FreeSetup({
  workspaceId,
  onConnected,
}: {
  workspaceId: string;
  onConnected?: (providerId: string) => void;
}) {
  const { t } = useTranslation("settings");
  const add = useAddFreeModels(workspaceId);
  return (
    <div className="flex flex-col gap-[13px]">
      <div className="text-sm">
        <p className="font-semibold text-warn">{t("freeModels.title")}</p>
        <ul className="mt-2 flex list-disc flex-col gap-[5px] pl-[13px]">
          <li>{t("freeModels.limit")}</li>
          <li>{t("freeModels.speed")}</li>
          <li>{t("freeModels.privacy")}</li>
        </ul>
      </div>
      <button
        type="button"
        className="m-bt m-go"
        disabled={add.isPending}
        onClick={() =>
          // The new account may take this button away before the answer: a
          // promise still tells, a mutate callback would not.
          add.mutateAsync().then(
            (provider) => onConnected?.(provider.id),
            () => undefined,
          )
        }
      >
        {add.isPending ? t("freeModels.installing") : t("freeModels.start")}
      </button>
      {add.isPending ? (
        <p role="status" className="t3 text-sm">
          {t("freeModels.wait")}
        </p>
      ) : null}
      {add.error === null ? null : (
        <p role="alert" className="m-err">
          {errorText(add.error)}
        </p>
      )}
    </div>
  );
}
