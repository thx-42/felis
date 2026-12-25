import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { useConnectChatgpt } from "../settings/subscription-queries.ts";

export function ChatgptConnect({
  workspaceId,
  onConnected,
}: {
  workspaceId: string;
  onConnected: (providerId: string) => void;
}) {
  const { t } = useTranslation("settings");
  const connect = useConnectChatgpt(workspaceId);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{t("addProvider.codex.hint")}</p>
      <button
        type="button"
        className="m-bt m-go"
        onClick={() =>
          // The new account may take this button away before the answer: a
          // promise still tells, a mutate callback would not.
          connect.mutateAsync().then(
            (connection) => onConnected(connection.providerId),
            () => undefined,
          )
        }
        disabled={connect.isPending}
      >
        {connect.isPending
          ? t("addProvider.codex.connecting")
          : t("addProvider.codex.connect")}
      </button>
      {connect.error === null ? null : (
        <p role="alert" className="m-error">
          {errorText(connect.error)}
        </p>
      )}
    </div>
  );
}
