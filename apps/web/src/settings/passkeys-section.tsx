import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { passkeyCreationError } from "../auth/actions.ts";
import { authClient } from "../auth/client.ts";
import { i18n } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { RowIcon, Section } from "./section.tsx";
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

function PlusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function Passkeys() {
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

  return (
    <Section
      title={t("security.passkeys.title")}
      action={
        <Button
          variant="secondary"
          size="sm"
          disabled={add.isPending}
          data-glow="security"
          onClick={() => {
            setMessage(undefined);
            add.mutate();
          }}
        >
          <PlusIcon />
          {add.isPending
            ? t("security.passkeys.creating")
            : t("security.passkeys.add")}
        </Button>
      }
    >
      <p className="t3 text-sm">{t("security.passkeys.hint")}</p>
      {query.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(query.error)}
        </p>
      ) : null}
      {(query.data ?? []).length === 0 ? null : (
        <ul className="card flex flex-col p-1.5">
          {(query.data ?? []).map((passkey) => (
            <li key={passkey.id} className="row">
              <RowIcon>
                <circle cx="8" cy="15" r="4" />
                <path d="M11 12l8-8M16 7l2 2" />
              </RowIcon>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {passkey.name ?? t("security.passkeys.defaultName")}
                </div>
                {passkey.createdAt ? (
                  <div className="t3 text-xs">
                    {formatDate(passkey.createdAt)}
                  </div>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => void removePasskey(passkey)}
              >
                {t("security.passkeys.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {message === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      )}
    </Section>
  );
}
