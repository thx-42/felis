import {
  type Workspace,
  type WorkspaceCard,
  workspaceSchema,
  z,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import {
  useWorkspaceForm,
  WorkspaceFields,
} from "../onboarding/workspace-fields.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Card, CardTitle } from "../ui/card.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { WorkspaceTour } from "./workspace-tour.tsx";

type Outcome = NonNullable<WorkspaceCard["outcome"]>;

type Props = {
  card: WorkspaceCard;
  messageId: string;
};

const createResponseSchema = z.object({ workspace: workspaceSchema });

const purposeKeys = [
  "workspaceCard.purposes.home",
  "workspaceCard.purposes.work",
  "workspaceCard.purposes.personal",
  "workspaceCard.purposes.association",
] as const;

const answerPath = (messageId: string) =>
  `/api/workspace-cards/${encodeURIComponent(messageId)}`;

function useDecline(messageId: string, onDone: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(answerPath(messageId), z.object({}), {
        body: { choice: "decline" },
      }),
    onSuccess: () => {
      onDone();
      return queryClient.invalidateQueries({ queryKey: ["thread"] });
    },
  });
}

function Done({ outcome, name }: { outcome: Outcome; name: string }) {
  const { t } = useTranslation("chat");
  if (outcome.kind === "declined") {
    return (
      <p role="status" className="t2 mt-1 text-[13px]">
        {t("workspaceCard.declined")}
      </p>
    );
  }
  const createdName = outcome.name ?? name;
  return (
    <p
      role="status"
      className="t2 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]"
    >
      <LineIcon d={icons.check} className="size-4 flex-none" />
      <span>{t("workspaceCard.created", { name: createdName })}</span>
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId: outcome.workspaceId }}
        className="text-accent"
      >
        {t("workspaceCard.open")}
      </Link>
    </p>
  );
}

function ErrorNote({ error }: { error: Error | null }) {
  if (error === null) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {errorText(error)}
    </p>
  );
}

function DeclineButton({
  decline,
  disabled = false,
}: {
  decline: ReturnType<typeof useDecline>;
  disabled?: boolean;
}) {
  const { t } = useTranslation("chat");
  return (
    <Button
      variant="secondary"
      disabled={disabled || decline.isPending}
      onClick={() => decline.mutate()}
    >
      {t("workspaceCard.decline")}
    </Button>
  );
}

function Closed({
  card,
  decline,
  onOpen,
}: {
  card: WorkspaceCard;
  decline: ReturnType<typeof useDecline>;
  onOpen: () => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <WorkspaceTour
      header={
        <div>
          <CardTitle className="text-[15px] font-semibold">
            {t("workspaceCard.title")}
          </CardTitle>
          <p className="t2 mt-1.5 text-sm leading-normal">
            {card.reason || t("workspaceCard.pitch")}
          </p>
        </div>
      }
      footer={
        <>
          <Button variant="accent" onClick={onOpen}>
            {t("workspaceCard.create")}
          </Button>
          <DeclineButton decline={decline} />
          <ErrorNote error={decline.error} />
        </>
      }
    />
  );
}

function Purposes({ form }: { form: ReturnType<typeof useWorkspaceForm> }) {
  const { t } = useTranslation("chat");
  return (
    <fieldset className="field m-0 border-0 p-0">
      <legend className="label p-0">{t("workspaceCard.purpose")}</legend>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {purposeKeys.map((key) => {
          const label = t(key);
          const active = form.name === label;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => form.setName(label)}
              className={cn(
                "chip transition-colors hover:border-accent hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                active && "accent",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function CreateForm({
  card,
  messageId,
  decline,
  onCreated,
}: {
  card: WorkspaceCard;
  messageId: string;
  decline: ReturnType<typeof useDecline>;
  onCreated: (workspace: Workspace) => void;
}) {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const form = useWorkspaceForm(
    (workspace) => {
      onCreated(workspace);
      return queryClient.invalidateQueries({ queryKey: ["thread"] });
    },
    {
      initialName: card.name,
      create: async (body) => {
        const response = await api(
          answerPath(messageId),
          createResponseSchema,
          {
            body: { choice: "create", workspace: body },
          },
        );
        return response.workspace;
      },
    },
  );
  const busy = form.mutation.isPending || decline.isPending;
  const error = form.mutation.error ?? decline.error;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.name.trim() !== "") form.mutation.mutate();
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <Purposes form={form} />
      <WorkspaceFields form={form} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="accent"
          disabled={busy || form.name.trim() === ""}
        >
          {form.mutation.isPending
            ? t("workspaceCard.creating")
            : t("workspaceCard.submit", { name: form.name })}
        </Button>
        <DeclineButton decline={decline} disabled={form.mutation.isPending} />
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

/** A workspace an agent proposes; the form opens in the card itself (D-283). */
export function WorkspaceCardView({ card, messageId }: Props) {
  const { t } = useTranslation("chat");
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined);
  const currentOutcome = outcome ?? card.outcome;
  const decline = useDecline(messageId, () => setOutcome({ kind: "declined" }));
  if (currentOutcome !== undefined) {
    return <Done outcome={currentOutcome} name={card.name} />;
  }
  if (!open) {
    return (
      <Closed card={card} decline={decline} onOpen={() => setOpen(true)} />
    );
  }
  return (
    <Card className="mt-2 flex max-w-2xl flex-col gap-3 p-4">
      <CardTitle className="text-sm font-semibold">
        {t("workspaceCard.formTitle")}
      </CardTitle>
      <CreateForm
        card={card}
        messageId={messageId}
        decline={decline}
        onCreated={(workspace) => {
          setOutcome({
            kind: "created",
            workspaceId: workspace.id,
            name: workspace.name,
          });
        }}
      />
    </Card>
  );
}
