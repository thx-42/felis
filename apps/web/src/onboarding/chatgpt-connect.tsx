import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { useConnectChatgpt } from "../settings/subscription-queries.ts";
import { Button } from "../ui/button.tsx";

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
      <Button
        variant="accent"
        size="lg"
        onClick={() =>
          connect.mutate(undefined, {
            onSuccess: (connection) => onConnected(connection.providerId),
          })
        }
        disabled={connect.isPending}
      >
        {connect.isPending
          ? t("addProvider.codex.connecting")
          : t("addProvider.codex.connect")}
      </Button>
      {connect.error === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {errorText(connect.error)}
        </p>
      )}
    </div>
  );
}
