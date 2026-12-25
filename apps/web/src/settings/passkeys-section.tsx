import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { passkeyCreationError } from "../auth/actions.ts";
import { authClient } from "../auth/client.ts";
import { i18n } from "../i18n/i18n.ts";
import { IconTile, Pill } from "../kit/bits.tsx";
import { Fold } from "../kit/fold.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { authFailure, formatDate } from "./security-shared.ts";

async function loadPasskeys() {
  const result = await authClient.passkey.listUserPasskeys();
  if (result.error) {
    throw authFailure(
      result.error,
      i18n.t("settings:security.passkeys.loadFailed"),
    );
  }
  return result.data;
}

type Passkey = Awaited<ReturnType<typeof loadPasskeys>>[number];

function PasskeyRow({
  passkey,
  busy,
  onRemove,
}: {
  passkey: Passkey;
  busy: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <Row
      title={passkey.name ?? t("security.passkeys.defaultName")}
      text={passkey.createdAt ? formatDate(passkey.createdAt) : undefined}
      aside={
        <Button size="sm" variant="ghost" disabled={busy} onClick={onRemove}>
          {t("security.passkeys.remove")}
        </Button>
      }
    />
  );
}

/** One's passkeys, how to add one and how to remove one. */
function usePasskeys() {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["passkeys"], queryFn: loadPasskeys });
  const [message, setMessage] = useState<string>();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["passkeys"] });

  const add = useMutation({
    mutationFn: async () => {
      const result = await authClient.passkey.addPasskey({
        name: t("security.passkeys.name", { date: formatDate(new Date()) }),
      });
      if (result.error) {
        throw new Error(passkeyCreationError(result.error));
      }
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const result = await authClient.passkey.deletePasskey({ id });
      if (result.error) {
        throw authFailure(result.error, t("security.passkeys.deleteFailed"));
      }
    },
    onSuccess: refresh,
  });

  async function removePasskey(passkey: Passkey) {
    setMessage(undefined);
    try {
      await remove.mutateAsync(passkey.id);
    } catch (failure) {
      setMessage(errorText(failure));
    }
  }

  return { query, add, remove, message, setMessage, removePasskey };
}

/** One's passkeys, unfolded under their line. */
export function Passkeys() {
  const { t } = useTranslation("settings");
  const { query, add, remove, message, setMessage, removePasskey } =
    usePasskeys();
  const list = query.data ?? [];
  const wrong = message ?? (query.error ?? add.error)?.message;
  return (
    <Fold
      lead={<IconTile name="lock" />}
      title={t("security.passkeys.title")}
      text={t("security.passkeys.cardHint")}
      aside={
        query.isSuccess ? (
          <Pill tone={list.length > 0 ? "good" : "plain"}>{list.length}</Pill>
        ) : null
      }
      glow="security"
    >
      {list.map((passkey) => (
        <PasskeyRow
          key={passkey.id}
          passkey={passkey}
          busy={remove.isPending}
          onRemove={() => void removePasskey(passkey)}
        />
      ))}
      <Row
        title={t("security.passkeys.add")}
        text={t("security.passkeys.hint")}
        aside={
          <Button
            size="sm"
            disabled={add.isPending}
            onClick={() => {
              setMessage(undefined);
              add.mutate();
            }}
          >
            {add.isPending
              ? t("security.passkeys.creating")
              : t("security.passkeys.addShort")}
          </Button>
        }
      />
      {wrong === undefined ? null : (
        <p role="alert" className="m-err">
          {wrong}
        </p>
      )}
    </Fold>
  );
}
