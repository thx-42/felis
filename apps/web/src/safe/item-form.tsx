import type {
  SafeItemDetail,
  SafeView,
  SidebarMember,
  TypedFields,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import { AgentsPicker } from "./agents-picker.tsx";
import { blank, KindFields, type NewKind, Text } from "./kind-fields.tsx";
import { useSaveItem } from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";

type Props = {
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
  kind: NewKind | "passkey";
  /** The item being changed; none when it is a new one. */
  known: SafeItemDetail | undefined;
  onClose: () => void;
  onSaved: (id: string) => void;
};

function SafeSelect(props: {
  safes: SafeView[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  return (
    <div className="label flex flex-col gap-[5px]">
      {t("form.safe")}
      <Select
        label={t("form.safe")}
        value={props.value}
        options={props.safes.map((safe) => ({
          id: safe.id,
          label: safeName(safe),
        }))}
        onChange={props.onChange}
      />
    </div>
  );
}

/** What the item holds, or a blank of its kind; a passkey has nothing to type. */
function startingFields(
  kind: NewKind | "passkey",
  known: SafeItemDetail | undefined,
): TypedFields | undefined {
  if (kind === "passkey") return undefined;
  return known && known.fields.kind !== "passkey" ? known.fields : blank[kind];
}

/** Its name, which is also how agents call it. */
function NameLine(props: { value: string; onChange: (name: string) => void }) {
  const { t } = useTranslation("safe");
  return (
    <>
      <Text
        id="safe-name"
        label={t("form.name")}
        placeholder={t("form.namePlaceholder")}
        mono
        {...props}
      />
      <small className="t3 -mt-2 text-xs">
        {t("form.nameHint", { ref: `{{vault:${props.value || "nom"}}}` })}
      </small>
    </>
  );
}

/** Creating an item, or changing one. */
export function ItemForm({ kind, known, ...props }: Props) {
  const { t } = useTranslation("safe");
  const save = useSaveItem(props.workspaceId);
  const writable = props.safes.filter((safe) => safe.role !== "read");
  const [safeId, setSafeId] = useState(known?.safeId ?? writable[0]?.id ?? "");
  // The version these fields were filled from, whatever is reloaded since.
  const [openedAt] = useState(known?.updatedAt);
  const [name, setName] = useState(known?.name ?? "");
  const [description, setDescription] = useState(known?.description ?? "");
  const [sites, setSites] = useState(known?.sites.join(", ") ?? "");
  const [agents, setAgents] = useState({
    allAgents: known?.allAgents ?? false,
    agentIds: known?.agentIds ?? [],
  });
  const [fields, setFields] = useState(() => startingFields(kind, known));
  function submit() {
    const data = {
      safeId,
      name: name.trim(),
      description,
      sites: sites.split(/[\s,]+/).filter(Boolean),
      ...agents,
      ...(fields ? { fields } : {}),
      ...(openedAt ? { unchangedSince: openedAt } : {}),
    };
    save.mutate(
      { id: known?.id, data },
      { onSuccess: (saved) => props.onSaved(saved.id) },
    );
  }
  return (
    <FormDialog
      title={
        known ? t("form.editTitle", { name: known.name }) : t(`kinds.${kind}`)
      }
      submitLabel={t("form.save")}
      canSubmit={name.trim() !== ""}
      state={{
        isPending: save.isPending,
        error: save.error ? new Error(errorText(save.error)) : null,
      }}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <NameLine value={name} onChange={setName} />
      <Text
        id="safe-description"
        label={t("form.description")}
        value={description}
        onChange={setDescription}
      />
      {fields ? <KindFields fields={fields} set={setFields} /> : null}
      <Text
        id="safe-sites"
        label={t("fields.sites")}
        value={sites}
        placeholder="tdac.immigration.go.th"
        onChange={setSites}
      />
      {writable.length > 1 ? (
        <SafeSelect safes={writable} value={safeId} onChange={setSafeId} />
      ) : null}
      <AgentsPicker
        members={props.members}
        value={agents}
        onChange={setAgents}
      />
    </FormDialog>
  );
}
