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
import {
  useWorkspaceForm,
  WorkspaceFields,
} from "../onboarding/workspace-fields.tsx";
import { Button } from "../ui/button.tsx";
import { CardDone, CardError, CardPan } from "./card-pan.tsx";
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
    return <CardDone>{t("workspaceCard.declined")}</CardDone>;
  }
  return (
    <CardDone>
      <span>{t("workspaceCard.created", { name: outcome.name ?? name })}</span>
      <Link to="/w/$workspaceId" params={{ workspaceId: outcome.workspaceId }}>
        {t("workspaceCard.open")}
      </Link>
    </CardDone>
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
      title={t("workspaceCard.title")}
      text={card.reason || t("workspaceCard.pitch")}
      footer={
        <>
          <Button variant="accent" onClick={onOpen}>
            {t("workspaceCard.create")}
          </Button>
          <DeclineButton decline={decline} />
          <CardError error={decline.error} />
        </>
      }
    />
  );
}

function Purposes({ form }: { form: ReturnType<typeof useWorkspaceForm> }) {
  const { t } = useTranslation("chat");
  return (
    <fieldset className="m-field m-0 border-0 p-0">
      <legend className="m-lb p-0">{t("workspaceCard.purpose")}</legend>
      <div className="m-chips mt-2">
        {purposeKeys.map((key) => {
          const label = t(key);
          const active = form.name === label;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => form.setName(label)}
              className={active ? "m-on" : undefined}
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
    <form onSubmit={submit}>
      <Purposes form={form} />
      <WorkspaceFields form={form} />
      <div className="m-cks">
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
      <CardError error={error} />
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
    <CardPan icon="home" title={t("workspaceCard.formTitle")}>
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
    </CardPan>
  );
}
