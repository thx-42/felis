import type {
  SafeItemDetail,
  SafeView,
  SidebarMember,
  TypedFields,
} from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { AgentsPicker } from "./agents-picker.tsx";
import { blank, KindFields, type NewKind, Text } from "./kind-fields.tsx";
import { useSafeItem, useSaveItem } from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";
import type { Pane } from "./safe-open.tsx";

type Props = {
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
  onDone: (id?: string) => void;
};

function SafeSelect(props: {
  safes: SafeView[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  return (
    <div className="label flex flex-col gap-1.5">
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

function Actions(props: {
  error: Error | null;
  disabled: boolean;
  onCancel: () => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <>
      {props.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(props.error)}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="accent" disabled={props.disabled}>
          {t("form.save")}
        </Button>
        <Button variant="ghost" onClick={props.onCancel}>
          {t("form.cancel")}
        </Button>
      </div>
    </>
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

function Form({
  props,
  kind,
  known,
}: {
  props: Props;
  kind: NewKind | "passkey";
  known: SafeItemDetail | undefined;
}) {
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
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      { onSuccess: (saved) => props.onDone(saved.id) },
    );
  }
  return (
    <form onSubmit={submit} className="card card-pad flex flex-col gap-3.5">
      <h2 className="h2">
        {known
          ? t("form.editTitle", { name: known.name })
          : t("form.newTitle", { kind: t(`kinds.${kind}`) })}
      </h2>
      <SafeSelect safes={writable} value={safeId} onChange={setSafeId} />
      <Text
        id="safe-name"
        label={t("form.name")}
        value={name}
        placeholder={t("form.namePlaceholder")}
        onChange={setName}
        mono
      />
      <small className="t3 -mt-2 text-xs">
        {t("form.nameHint", { ref: `{{vault:${name || "nom"}}}` })}
      </small>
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
      <AgentsPicker
        members={props.members}
        value={agents}
        onChange={setAgents}
      />
      <Actions
        error={save.error}
        disabled={save.isPending || name.trim() === ""}
        onCancel={() => props.onDone(known?.id)}
      />
    </form>
  );
}

/** Creating an item, or changing one (mockup § 4). */
export function ItemForm(
  props: Props & { pane: Extract<Pane, { show: "edit" | "new" }> },
) {
  const { pane } = props;
  const known = useSafeItem(
    props.workspaceId,
    pane.show === "edit" ? pane.id : undefined,
  );
  if (pane.show === "new")
    return (
      <Form key={pane.kind} props={props} kind={pane.kind} known={undefined} />
    );
  if (!known.data) return null;
  return (
    <Form
      key={known.data.id}
      props={props}
      kind={known.data.kind}
      known={known.data}
    />
  );
}
