import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { passkeyCreationError } from "../auth/actions.ts";
import { authClient } from "../auth/client.ts";
import { i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { errorText } from "./errors.ts";
import { Badge, CardFoot, CardTop, GroupHead, SetCard } from "./kit.tsx";
import { RowIcon } from "./section.tsx";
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
    <li className="flex min-h-[54px] items-center gap-3 px-3.5 py-2.5">
      <RowIcon>
        <circle cx="8" cy="15" r="4" />
        <path d="M11 12l8-8M16 7l2 2" />
      </RowIcon>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {passkey.name ?? t("security.passkeys.defaultName")}
        </div>
        {passkey.createdAt ? (
          <div className="t3 text-[13px]">{formatDate(passkey.createdAt)}</div>
        ) : null}
      </div>
      <Button variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
        {t("security.passkeys.remove")}
      </Button>
    </li>
  );
}

function PasskeysCard({
  count,
  loaded,
  adding,
  onAdd,
}: {
  count: number;
  loaded: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <SetCard dashed className="sm:col-span-2 xl:col-span-2">
      <CardTop
        face={
          <Badge color="var(--accent)" size={40}>
            P
          </Badge>
        }
        title={t("security.passkeys.title")}
        subtitle={t("security.passkeys.cardHint")}
      />
      <CardFoot>
        <i className={cn("dot", count === 0 && "off")} />
        <span className="min-w-0 flex-1 truncate">
          {loaded ? t("security.passkeys.count", { count }) : null}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={adding}
          data-glow="security"
          onClick={onAdd}
        >
          <PlusIcon />
          {adding
            ? t("security.passkeys.creating")
            : t("security.passkeys.add")}
        </Button>
      </CardFoot>
    </SetCard>
  );
}

function PasskeysList({
  list,
  meta,
  error,
  message,
  busy,
  onRemove,
}: {
  list: Passkey[];
  meta: number | undefined;
  error: string | undefined;
  message: string | undefined;
  busy: boolean;
  onRemove: (passkey: Passkey) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <section className="flex min-w-0 flex-col sm:col-span-2 xl:col-span-3">
      <GroupHead title={t("security.passkeys.title")} meta={meta} />
      <p className="t3 mb-2 text-sm">{t("security.passkeys.hint")}</p>
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {list.length === 0 ? null : (
        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {list.map((passkey) => (
            <PasskeyRow
              key={passkey.id}
              passkey={passkey}
              busy={busy}
              onRemove={() => onRemove(passkey)}
            />
          ))}
        </ul>
      )}
      {message === undefined ? null : (
        <p role="alert" className="mt-2 text-sm text-danger">
          {message}
        </p>
      )}
    </section>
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

  const list = query.data ?? [];
  return (
    <>
      <PasskeysCard
        count={list.length}
        loaded={query.isSuccess}
        adding={add.isPending}
        onAdd={() => {
          setMessage(undefined);
          add.mutate();
        }}
      />
      <PasskeysList
        list={list}
        meta={query.data === undefined ? undefined : list.length}
        error={
          query.isError
            ? errorText(query.error)
            : add.error
              ? errorText(add.error)
              : undefined
        }
        message={message}
        busy={remove.isPending}
        onRemove={(passkey) => void removePasskey(passkey)}
      />
    </>
  );
}
