import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useSafeChoices } from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";
import {
  choiceGroups,
  type KeyUse,
  refName,
  vaultRef,
} from "./vault-choices.ts";

const itemClass =
  "flex h-8 cursor-pointer select-none items-center gap-2 rounded-sm px-[8px] text-[13px] outline-none data-[highlighted]:bg-hover";

function Stroke({ d, size = 14 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const keyPath = "M14 10a4 4 0 1 0-3.5 4L12 15.5h2v2h2v2h3v-3l-5-5.5z";
const chevronPath = "M7 10l5 5 5-5";
const listPath = "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01";

type Props = {
  /** The vaults' workspace; empty while none is chosen. */
  workspaceId: string;
  use: KeyUse;
  /** A `{{vault:name}}` reference, or "". */
  value: string;
  onChange: (value: string) => void;
  /** The control's accessible name. */
  label: string;
  disabled?: boolean;
  className?: string;
};

/** What the closed menu shows: the chosen key, or what to do. */
function Shown({ value }: { value: string }) {
  const { t } = useTranslation("safe");
  const name = refName(value);
  if (name !== null) {
    return (
      <span className="t2 min-w-0 flex-1 truncate">
        <Trans
          t={t}
          i18nKey="picker.chosen"
          values={{ name }}
          components={[
            <span key="name" className="mono text-[12.5px] text-ink" />,
          ]}
        />
      </span>
    );
  }
  return (
    <span className={cn("min-w-0 flex-1 truncate", value ? "mono" : "t3")}>
      {value || t("picker.choose")}
    </span>
  );
}

function Typed(props: Props & { onList: (() => void) | undefined }) {
  const { t } = useTranslation("safe");
  return (
    <span className={cn("flex items-center gap-[5px]", props.className)}>
      <input
        aria-label={props.label}
        placeholder="{{vault:nom}}"
        value={props.value}
        autoComplete="off"
        spellCheck={false}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.target.value)}
        className="input mono h-8 min-w-0 flex-1 text-[12.5px]"
      />
      {props.onList ? (
        <button
          type="button"
          className="icon-btn size-[26px] flex-none"
          aria-label={t("picker.list")}
          title={t("picker.list")}
          disabled={props.disabled}
          onClick={props.onList}
        >
          <Stroke d={listPath} size={13} />
        </button>
      ) : null}
    </span>
  );
}

/**
 * Picks a key of the vault for felis itself (D-155): the items the person
 * may open, under their vault, kept to those fit for the use. Typing the
 * reference stays possible.
 */
export function VaultItemPicker(props: Props) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const choices = useSafeChoices(props.workspaceId);
  const [typing, setTyping] = useState(false);
  if (typing || !choices.isSuccess) {
    const back = choices.isSuccess ? () => setTyping(false) : undefined;
    return <Typed {...props} onList={back} />;
  }
  const groups = choiceGroups(choices.data, props.use);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={props.label}
        disabled={props.disabled ?? false}
        className={cn(
          "input flex h-8 items-center gap-2 text-left text-[13px]",
          props.className,
        )}
      >
        <span className="t3 flex">
          <Stroke d={keyPath} />
        </span>
        <Shown value={props.value} />
        <span className="t3 flex">
          <Stroke d={chevronPath} />
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="pop z-50 max-h-80 min-w-64 overflow-y-auto p-[5px] text-ink"
        >
          {groups.length === 0 ? (
            <p className="t3 px-[8px] py-2 text-[13px]">{t("picker.empty")}</p>
          ) : null}
          {groups.map((group) => (
            <DropdownMenu.Group key={group.safe.id}>
              <DropdownMenu.Label className="eyebrow px-[8px] pt-2 pb-[5px]">
                {safeName(group.safe)}
              </DropdownMenu.Label>
              {group.items.map((item) => (
                <DropdownMenu.Item
                  key={item.name}
                  className={cn(
                    itemClass,
                    refName(props.value) === item.name && "bg-hover",
                  )}
                  onSelect={() => props.onChange(vaultRef(item.name))}
                >
                  <span className="mono flex-1 text-[12.5px]">{item.name}</span>
                  <span className="t3 text-xs">
                    {item.genre === null
                      ? t(`kinds.${item.kind}`)
                      : t(`genres.${item.genre}`)}
                  </span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Group>
          ))}
          <DropdownMenu.Separator className="my-[5px] h-px bg-line" />
          {props.value === "" ? null : (
            <DropdownMenu.Item
              className={itemClass}
              onSelect={() => props.onChange("")}
            >
              {t("picker.none")}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            className={itemClass}
            onSelect={() => setTyping(true)}
          >
            {t("picker.type")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
