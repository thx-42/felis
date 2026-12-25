import {
  type SafeFieldsView,
  type SafeItemDetail,
  type SafeView,
  type SidebarMember,
  totpNow,
} from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";
import { Face } from "../shell/faces.tsx";
import { ItemForm } from "./item-form.tsx";
import { ItemUses } from "./item-uses.tsx";
import { useDeleteItem, useSafeItem } from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";

function Field(props: {
  label: string;
  value: string;
  secret?: boolean;
  mono?: boolean;
  /** Said, not something to copy. */
  plain?: boolean;
}) {
  const { t } = useTranslation("safe");
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const hidden = props.secret === true && !shown;
  async function copy() {
    const result = await copyText(props.value);
    if (!result.ok) {
      setCopied(false);
      setCopyError(result.error);
      return;
    }
    setCopyError(undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }
  if (props.value === "") return null;
  return (
    <div className="m-fact m-safe-fact">
      <span>{props.label}</span>
      <b className={cn((props.mono || hidden) && "m-mono", hidden && "m-hid")}>
        {hidden ? "••••••••••" : props.value}
      </b>
      {props.secret ? (
        <button
          type="button"
          className="m-bt m-sm"
          onClick={() => setShown(!shown)}
        >
          {t(shown ? "item.hide" : "item.show")}
        </button>
      ) : null}
      {props.plain ? null : (
        <button type="button" className="m-bt m-sm" onClick={() => void copy()}>
          {t(copied ? "item.copied" : "item.copy")}
        </button>
      )}
      {copyError ? (
        <p role="alert" className="m-err-text">
          {copyError}
        </p>
      ) : null}
    </div>
  );
}

/** The site's 2FA code, renewed as it runs out. */
function Totp({ secretKey }: { secretKey: string }) {
  const { t } = useTranslation("safe");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  let current: ReturnType<typeof totpNow>;
  try {
    current = totpNow(secretKey, now);
  } catch {
    return <p className="m-err-text">{t("item.badTotp")}</p>;
  }
  const code = `${current.code.slice(0, 3)} ${current.code.slice(3)}`;
  return (
    <Field
      label={t("fields.totpNow", {
        seconds: Math.ceil(current.remainingMs / 1000),
      })}
      value={code}
      mono
    />
  );
}

function Fields({ fields }: { fields: SafeFieldsView }) {
  const { t } = useTranslation("safe");
  switch (fields.kind) {
    case "login":
      return (
        <>
          <Field label={t("fields.username")} value={fields.username} />
          <Field label={t("fields.password")} value={fields.password} secret />
          {fields.totp ? <Totp secretKey={fields.totp} /> : null}
        </>
      );
    case "secret":
      return (
        <Field
          label={t(`genres.${fields.genre}`)}
          value={fields.value}
          secret
        />
      );
    case "card":
      return (
        <>
          <Field label={t("fields.holder")} value={fields.holder} />
          <Field label={t("fields.number")} value={fields.number} secret mono />
          <Field label={t("fields.expiry")} value={fields.expiry} />
          <Field label={t("fields.cvc")} value={fields.cvc} secret mono />
        </>
      );
    case "passkey":
      return (
        <>
          <Field label={t("fields.site")} value={fields.rpId} />
          <Field label={t("fields.account")} value={fields.userName} />
        </>
      );
  }
}

/** Which agents may use it, by their faces. */
function Allowed({
  item,
  members,
}: {
  item: SafeItemDetail;
  members: SidebarMember[];
}) {
  const { t } = useTranslation("safe");
  const agents = members.filter((one) => item.agentIds.includes(one.id));
  const names = agents.map((one) => one.displayName);
  const text = item.allAgents
    ? t("item.allAgents")
    : names.length > 0
      ? t("item.onlyAgents", {
          names: new Intl.ListFormat(currentLocale()).format(names),
        })
      : t("item.noAgent");
  return (
    <div className="m-fact m-safe-fact">
      <span>{t("item.agents")}</span>
      {item.allAgents
        ? null
        : agents.map((one) => (
            <Face
              key={one.id}
              size={28}
              who={{
                handle: one.handle,
                name: one.displayName,
                appearance: one.appearance,
              }}
            />
          ))}
      <b>{text}</b>
    </div>
  );
}

function DeleteItem({
  item,
  workspaceId,
  onClose,
  onGone,
}: {
  item: SafeItemDetail;
  workspaceId: string;
  onClose: () => void;
  onGone: () => void;
}) {
  const { t } = useTranslation("safe");
  const remove = useDeleteItem(workspaceId);
  return (
    <FormDialog
      danger
      title={t("item.deleteTitle", { name: item.name })}
      submitLabel={t("item.delete")}
      state={remove}
      onSubmit={() => remove.mutate(item.id, { onSuccess: onGone })}
      onClose={onClose}
    >
      <p className="text-ink-2">{t("item.deleteText")}</p>
    </FormDialog>
  );
}

/** What an item holds, once opened. */
export function ItemView(props: {
  workspaceId: string;
  itemId: string;
  safes: SafeView[];
  members: SidebarMember[];
  onGone: () => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const item = useSafeItem(props.workspaceId, props.itemId);
  const [asked, setAsked] = useState<"edit" | "delete">();
  if (!item.data) return null;
  const data = item.data;
  const safe = props.safes.find((one) => one.id === data.safeId);
  const close = () => setAsked(undefined);
  return (
    <div className="m-safe-item">
      {data.description ? <p>{data.description}</p> : null}
      <div>
        <Field label={t("fields.kind")} value={t(`kinds.${data.kind}`)} plain />
        <Fields fields={data.fields} />
        <Field label={t("fields.sites")} value={data.sites.join(", ")} plain />
        <Field
          label={t("form.safe")}
          value={safe ? safeName(safe) : ""}
          plain
        />
        <Allowed item={data} members={props.members} />
      </div>
      <ItemUses
        item={data}
        members={props.members}
        workspaceId={props.workspaceId}
      />
      {safe && safe.role !== "read" ? (
        <div className="m-two">
          <button
            type="button"
            className="m-bt"
            onClick={() => setAsked("delete")}
          >
            {t("item.delete")}
          </button>
          <button
            type="button"
            className="m-bt"
            onClick={() => setAsked("edit")}
          >
            {t("item.edit")}
          </button>
        </div>
      ) : null}
      {asked === "edit" ? (
        <ItemForm
          workspaceId={props.workspaceId}
          safes={props.safes}
          members={props.members}
          kind={data.kind}
          known={data}
          onClose={close}
          onSaved={close}
        />
      ) : null}
      {asked === "delete" ? (
        <DeleteItem
          item={data}
          workspaceId={props.workspaceId}
          onClose={close}
          onGone={props.onGone}
        />
      ) : null}
    </div>
  );
}
